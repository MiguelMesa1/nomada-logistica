import { createHash, timingSafeEqual } from "node:crypto";
import { demo } from "@/lib/store";
import { syncSales } from "@/lib/sync";

export const maxDuration = 60;
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  const secret = process.env.SYNC_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (demo || !secret || secret.length < 32 || !timingSafeEqual(digest(auth), digest("Bearer " + secret))) {
    return Response.json({ error: "Acceso no autorizado" }, { status: 401 });
  }
  const result = await syncSales("programador");
  return Response.json({ result }, { status: result === "ok" ? 200 : result === "busy" ? 409 : 502 });
}
