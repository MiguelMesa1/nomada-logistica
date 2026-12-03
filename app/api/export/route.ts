import { currentProfile } from "@/lib/auth";
import { csv, readFilters } from "@/lib/sales";
import { can, report } from "@/lib/store";

export async function GET(request: Request) {
  const profile = await currentProfile();
  if (!profile || !can(profile, "export")) {
    return Response.json({ error: "Acceso no autorizado" }, { status: profile ? 403 : 401, headers: { "Cache-Control": "private, no-store" } });
  }
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = readFilters(params);
  const { summary } = await report(filters, profile);
  const type = params.view === "ubicaciones" ? (params.location === "region" ? "Departamento" : "Ciudad") : "Post ID";
  const rows = type === "Post ID" ? summary.posts : type === "Ciudad" ? summary.cities : summary.regions;
  return new Response(csv([
    [type, "Pedidos válidos", "Valor comercial (COP)", "Ticket promedio (COP)", "Participación (%)"],
    ...rows.map(({ id, orders, revenue, ticket, share }) => [id || "Sin atribución", orders, revenue, Math.round(ticket * 100) / 100, Math.round(share * 10000) / 100]),
  ]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="nomada-ventas.csv"', "Cache-Control": "private, no-store" } });
}
