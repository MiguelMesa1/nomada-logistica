import { calcaId, calcaPhoto } from "@/lib/calcas-store";
import { logisticsProfile } from "@/lib/logistics-auth";
import { canAccess } from "@/lib/logistics";

export async function GET(request: Request) {
  const profile = await logisticsProfile();
  if (!profile || !canAccess(profile.role,"calcas")) return new Response(null,{ status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!calcaId.test(id)) return new Response(null,{ status: 404 });
  const photo = await calcaPhoto(id);
  if (!photo) return new Response(null,{ status: 404 });
  return new Response(new Uint8Array(photo),{ headers: {
    "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
