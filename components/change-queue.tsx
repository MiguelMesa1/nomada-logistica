import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { updateWorkRecord } from "@/app/logistics-actions";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isReturnReason, unclassifiedReturn, workflow, type Guide, type WorkRecord } from "@/lib/logistics";
import { bogotaDate } from "@/lib/format";

const changeField = (detail: string, label: string) =>
  detail.split(/\r?\n/).find((line) => line.startsWith(label + ": "))?.slice(label.length + 2).trim() ?? "";
const decisionTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" });

export function ChangeQueue({ records, guides, query, embedded = false }: {
  records: WorkRecord[]; guides: Guide[]; query: URLSearchParams; embedded?: boolean;
}) {
  const view = embedded ? "devoluciones" : "cambios";
  const reason = embedded ? query.get("motivo") ?? "" : "";
  const status = query.get("estadoCambio") ?? "";
  const selected = query.get("registro");
  const period = query.get("periodo") ?? "";
  const guidesById = new Map(guides.map((guide) => [guide.id, guide.number]));
  const decisionsById = new Map<string, WorkRecord[]>();
  for (const event of records) {
    if (event.type !== "event:cambios") continue;
    const decisions = decisionsById.get(event.title);
    if (decisions) decisions.push(event);
    else decisionsById.set(event.title, [event]);
  }
  const changes = records.filter((record) => record.type === "cambios").map((record) => ({
    record, reason: changeField(record.detail, "Motivo del cambio"), replacement: changeField(record.detail, "Producto que salió"),
    month: (changeField(record.detail, "Fecha del cambio") || bogotaDate(new Date(record.at))).slice(0, 7),
  }));
  const matches = changes.filter(({ record, reason: category, month }) => record.id === selected ||
    (!embedded || !period || month === period) && (!status || record.state === status) &&
    (!reason || (reason === unclassifiedReturn ? !category : category === reason)));
  const filters = (state: string) => {
    const next = new URLSearchParams({ modulo: view });
    if (state) next.set("estadoCambio", state);
    if (embedded && period) next.set("periodo", period);
    if (embedded && reason) next.set("motivo", reason);
    return "/?" + next + "#bandeja-cambios";
  };
  return <Card id="bandeja-cambios" className="change-queue">
    <CardHeader>
      <div><CardTitle>Bandeja de cambios</CardTitle>
        <CardDescription>{matches.length} {matches.length === 1 ? "registro" : "registros"}{isReturnReason(reason) ? " · " + reason : reason === unclassifiedReturn ? " · Sin clasificar" : ""}</CardDescription></div>
      <Link className="button button-primary" href="/?modulo=cambios&nuevo=1#registrar-cambio" prefetch={false}><Plus size={16} aria-hidden="true" />Registrar cambio</Link>
    </CardHeader>
    <nav className="log-segments change-filters" aria-label="Estado del cambio">
      {["", ...workflow.cambios].map((state) => <Link key={state} href={filters(state)} aria-current={state === status ? "page" : undefined} prefetch={false}>{state || "Todos"}</Link>)}
    </nav>
    {matches.length ? <>
      <div className="change-columns" aria-hidden="true"><span>Radicado</span><span>Guía</span><span>Motivo</span><span>Producto</span><span>Estado</span><span /></div>
      {matches.map(({ record, reason: category, replacement }) => {
        const guideNumber = guidesById.get(record.guide) ?? record.guide;
        const tone = record.state === "Aprobado" ? "success" : record.state === "Negado" ? "danger" : "warning";
        const decisions = decisionsById.get(record.id);
        return <details className="change-record" id={"cambio-" + record.id} key={record.id} open={selected === record.id || undefined}>
          <summary className="change-columns" aria-label={"Ver cambio " + record.id + " · " + record.title}>
            <span className="mono change-radicado" title={record.id}>{record.id.slice(0, 8).toUpperCase()}</span>
            <span className="mono change-guide">{guideNumber || "Sin guía"}</span>
            <span className="change-reason">{category || "Sin clasificar"}</span>
            <strong className="change-product">{record.title}{replacement ? " → " + replacement : ""}</strong>
            <span className={"log-badge log-badge-" + tone}>{record.state}</span>
            <ChevronDown size={16} aria-hidden="true" className="log-chevron" />
          </summary>
          <div className="record-body">
            {record.detail ? <p className="record-detail">{record.detail}</p> : null}
            <p className="muted">{record.author}{record.review ? " · Revisión " + record.review : ""}</p>
            <div className="log-links">
              {record.guide ? <Link className="text-link" prefetch={false}
                href={"/?" + new URLSearchParams({ modulo: "seguimiento", buscar: record.guide }) + "#expediente-guia"}>Ver seguimiento</Link> : null}
              {record.attachment ? <a className="text-link" href={"/api/logistica/evidencia?id=" + record.id}>Descargar evidencia</a> : null}
            </div>
            {decisions?.length ? <ol className="record-events">{decisions.map((event) => <li key={event.id}>{decisionTime.format(new Date(event.at))} · {event.author} · {event.detail}</li>)}</ol> : null}
            <form action={updateWorkRecord} className="admin-form" aria-label="Actualizar decisión">
              <input type="hidden" name="type" value="cambios" /><input type="hidden" name="id" value={record.id} />
              <input type="hidden" name="vistaCambios" value={view} /><input type="hidden" name="estadoCambio" value={status} />
              {embedded ? <><input type="hidden" name="periodo" value={period} /><input type="hidden" name="motivo" value={reason} /></> : null}
              <label>Decisión<select name="state" defaultValue={record.state}>
                {workflow.cambios.map((state) => <option key={state}>{state}</option>)}
              </select></label>
              <label>Nota de gestión<input name="note" maxLength={1200} /></label>
              <Button type="submit" variant="outline">Guardar decisión</Button>
            </form>
          </div>
        </details>;
      })}
    </> : <p className="empty">No hay cambios con los filtros seleccionados.</p>}
  </Card>;
}
