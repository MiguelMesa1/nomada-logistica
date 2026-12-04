import { destinationAutocomplete } from "@/lib/destination-coverage";
import { enabledDestinationCarriers } from "@/lib/destination-settings";
import { canAccess } from "@/lib/logistics";
import { logisticsProfile } from "@/lib/logistics-auth";

export async function GET(request: Request) {
  const profile = await logisticsProfile();
  const headers = { "Cache-Control": "private, no-store" };
  if (!profile || !canAccess(profile.role, "destinos")) {
    return Response.json([], { status: profile ? 403 : 401, headers });
  }
  const search = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (search.length < 2 || search.length > 64) return Response.json([], { headers });
  return Response.json(destinationAutocomplete(search, await enabledDestinationCarriers()), { headers });
}
