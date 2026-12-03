import { timingSafeEqual } from "node:crypto";
import type { Client as PgClient } from "pg";
// @ts-expect-error Deno resolves the npm import in the deployed edge function.
import pg from "npm:pg@8.16.3";
import { effiPeriod, refreshReturnSnapshot } from "../../lib/effi-return-snapshots.ts";
import { bogotaDate } from "../../lib/format.ts";

declare const Deno: { env: { get(name: string): string | undefined } };

export default async function refresh(request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = Deno.env.get("NOMADA_EFFI_RETURNS_CRON_TOKEN");
  const supplied = new TextEncoder().encode(request.headers.get("x-nomada-cron-token") ?? "");
  const expected = new TextEncoder().encode(secret ?? "");
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return new Response(null, { status: 401 });
  }

  const apiKey = Deno.env.get("NOMADA_EFFI_RETURNS_API_KEY");
  const connectionString = Deno.env.get("NOMADA_EFFI_RETURNS_DATABASE_URL");
  if (!apiKey || !connectionString) return new Response(null, { status: 503 });
  const db: PgClient = new pg.Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  try {
    await db.connect();
    const today = bogotaDate();
    await refreshReturnSnapshot(db, effiPeriod(today, today.slice(0, 7)), apiKey);
    return Response.json({ ok: true, date: today });
  } catch (error) {
    const failure = error instanceof Error && error.message.startsWith("MCP Effi HTTP ") ? error.message : "corte no disponible";
    console.error("Falló la actualización programada de Effi: " + failure);
    return Response.json({ ok: false }, { status: 502 });
  } finally {
    await db.end().catch(() => undefined);
  }
}
