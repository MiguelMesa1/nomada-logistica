import Link from "next/link";
import { CheckCircle2, Clock3, Search } from "lucide-react";
import { isOpenManagement, officeStage, type WorkRecord } from "@/lib/logistics";

export function CaseStatus({ type, state }: { type: "pqrs" | "oficina"; state?: string }) {
  const finished = Boolean(state && !isOpenManagement(type, state));
  const tone = finished ? "success" : state === "Reabierto" ? "danger" : state && state !== "Abierto" ? "info" : "warning";
  const Icon = finished ? CheckCircle2 : Clock3;
  const label = state ? type === "oficina" ? officeStage(state) : state : "Por iniciar";
  return <span className={`log-badge log-badge-${tone}`}><Icon size={14} aria-hidden="true" />{label}</span>;
}

export function caseOwner(record: Pick<WorkRecord, "assigned"> | undefined, viewer: string, names: Map<string, string>) {
  const assigned = record?.assigned;
  return assigned === viewer ? "Asignado a mí" : assigned ? names.get(assigned) || "Otra persona" : "Sin asignar";
}

export function ManagementArchiveTools({ route, anchor, search, page, hasMore, label, placeholder = "Guía, cliente o motivo" }: {
  route: URLSearchParams; anchor: string; search: string; page: number; hasMore: boolean; label: string; placeholder?: string;
}) {
  const href = (number: number, term = search) => {
    const query = new URLSearchParams(route);
    if (number > 1) query.set("paginaFinalizados", String(number));
    if (term) query.set("buscarCaso", term);
    return "/?" + query + "#" + anchor;
  };
  return <div className="personal-case-tools">
    <form className="search personal-case-search" action={"/#" + anchor} key={search}>
      {[...route].map(([name, value]) => <input type="hidden" name={name} value={value} key={name} />)}
      <input type="search" name="buscarCaso" maxLength={120} defaultValue={search}
        aria-label={label} placeholder={placeholder} />
      <button type="submit" aria-label="Buscar"><Search size={16} aria-hidden="true" /></button>
    </form>
    {search ? <Link className="text-link" href={href(1, "")} prefetch={false}>Limpiar búsqueda</Link> : null}
    {page > 1 || hasMore ? <nav className="log-links" aria-label="Páginas de gestiones finalizadas">
      {page > 1 ? <Link href={href(page - 1)} prefetch={false}>Anterior</Link> : null}
      <span>Página {page}</span>
      {hasMore ? <Link href={href(page + 1)} prefetch={false}>Siguiente</Link> : null}
    </nav> : null}
  </div>;
}
