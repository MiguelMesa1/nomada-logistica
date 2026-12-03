import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { createAdminClient } from "@insforge/sdk";
import { database } from "./store";

const bucketName = "nomada-evidencias";

export type Evidence = { content_type: string; content: Buffer };

function evidenceBucket() {
  const baseUrl = process.env.INSFORGE_URL;
  const apiKey = process.env.INSFORGE_API_KEY;
  if (!baseUrl || !apiKey) throw new Error("Almacenamiento de evidencias sin configurar");
  return createAdminClient({ baseUrl, apiKey }).storage.from(bucketName);
}

export async function stageEvidence(evidence?: Evidence) {
  if (!evidence) return [null, null, null, null] as const;
  scheduleEvidenceCleanup();
  const bucket = evidenceBucket();
  const key = randomUUID();
  // Reserve first so a failed or interrupted write leaves a file that can be collected.
  await database().query("insert into logistica.evidence_cleanup(object_key,ready_at) values($1,now() + interval '1 hour')", [key]);
  const file = new Blob([new Uint8Array(evidence.content)], { type: evidence.content_type });
  const { data, error } = await bucket.upload(key, file);
  if (error || data?.key !== key || !data.url) throw new Error("No se pudo guardar la evidencia");
  return [evidence.content_type, key, data.url, file.size] as const;
}

export async function downloadEvidence(key: string) {
  return evidenceBucket().download(key);
}

export function scheduleEvidenceCleanup() {
  after(async () => {
    try {
      if (!process.env.INSFORGE_URL || !process.env.INSFORGE_API_KEY) return;
      const db = database();
      const bucket = evidenceBucket();
      const { rows } = await db.query<{ object_key: string }>(`with ready as (
        select object_key from logistica.evidence_cleanup where ready_at <= now()
        order by ready_at limit 10 for update skip locked
      ) update logistica.evidence_cleanup queue set ready_at=now() + interval '15 minutes', deleting=true
      from ready where queue.object_key=ready.object_key returning queue.object_key`);
      const results = await Promise.allSettled(rows.map(async ({ object_key }) => {
        const { error } = await bucket.remove(object_key);
        if (error && error.statusCode !== 404) throw new Error("No se pudo retirar una evidencia del bucket");
        await db.query("delete from logistica.evidence_cleanup where object_key=$1", [object_key]);
      }));
      if (results.some(({ status }) => status === "rejected")) {
        console.error("Quedaron evidencias en cola para un nuevo intento de limpieza.");
      }
    } catch {
      console.error("La limpieza de evidencias se reintentará en una próxima operación.");
    }
  });
}
