import { logisticsProfile } from "@/lib/logistics-auth";
import { evidenceExtensions } from "@/lib/evidence";
import { downloadEvidence } from "@/lib/evidence-storage";
import { canAccess, isWarehouseTaskAssignee, type Module } from "@/lib/logistics";
import { getEvidence } from "@/lib/logistics-store";

const evidenceModules = {
  pqrs: "pqrs",
  oficina: "oficina",
  cambios: "cambios",
  tareas: "tareas",
  "event:pqrs": "pqrs",
  "event:oficina": "oficina",
} as const satisfies Record<string, Module>;

export async function GET(request: Request) {
  const profile = await logisticsProfile();
  if (!profile) return new Response(null, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return new Response(null, { status: 404 });
  const file = await getEvidence(id);
  const type = file && Object.hasOwn(evidenceModules, file.type) ? evidenceModules[file.type as keyof typeof evidenceModules] : null;
  if (!file || !type || !canAccess(profile.role, type) ||
    (profile.role === "bodega" && type === "tareas" && file.assigned !== profile.id && !isWarehouseTaskAssignee(file))) {
    return new Response(null, { status: 404 });
  }
  const extension = Object.hasOwn(evidenceExtensions, file.content_type) ? evidenceExtensions[file.content_type] : null;
  if (!extension) return new Response(null, { status: 404 });
  let body: BodyInit;
  if (file.object_key) {
    try {
      const { data, error } = await downloadEvidence(file.object_key);
      if (error || !data) return new Response(null, { status: error?.statusCode === 404 ? 404 : 502 });
      body = data;
    } catch {
      return new Response(null, { status: 502 });
    }
  } else if (file.content) {
    body = new Uint8Array(file.content);
  } else {
    return new Response(null, { status: 404 });
  }
  return new Response(body, { headers: {
    "Content-Type": file.content_type, "Content-Disposition": `attachment; filename="evidencia.${extension}"`,
    "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
  } });
}
