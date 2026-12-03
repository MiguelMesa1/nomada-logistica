import { createHash, timingSafeEqual } from "node:crypto";
import { sourceIds, syncLogistics, type SourceId } from "@/lib/logistics-sync";
import { demo } from "@/lib/store";
import { scheduleEvidenceCleanup } from "@/lib/evidence-storage";

export const maxDuration = 60;
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  const secret = process.env.SYNC_SECRET;
  if (demo || !secret || secret.length < 32 || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest("Bearer " + secret))) {
    return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  }
  const source = new URL(request.url).searchParams.get("fuente") as SourceId;
  if (!sourceIds.includes(source)) return Response.json({ error: "Fuente no válida" }, { status: 400 });
  scheduleEvidenceCleanup();
  const result = await syncLogistics(source, "programador");
  return Response.json({ result }, { status: result === "ok" ? 200 : result === "busy" ? 409 : 502 });
}
