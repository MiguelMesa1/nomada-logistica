import { EffiNoveltySolutionForm } from "./effi-novelty-solution-form";
import { effiNoveltyByKey, effiNoveltyHistory, effiNoveltyOptions } from "@/lib/effi-insights";
import { canSolveEffiNovelty, effiSolutionCatalog, type EffiNovelty } from "@/lib/effi-novelty";
import { addDays, bogotaDate } from "@/lib/format";

const datetime = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" });
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });
const currency = (value: string) => value && Number.isFinite(Number(value)) ? money.format(Number(value)) : value;

export function effiNoveltyDate(value: string, utc = true) {
  if (!value || value.startsWith("0000-00-00")) return "";
  if (!utc || value.length === 10) return [value.slice(0, 10).split("-").reverse().join("/"), value.slice(11, 16)].filter(Boolean).join(" ");
  const date = new Date(value.replace(" ", "T") + (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? "Z" : ""));
  return Number.isFinite(date.getTime()) ? datetime.format(date) : "";
}

function Facts({ rows }: { rows: [string, string][] }) {
  return <dl className="novelty-facts">{rows.filter(([, value]) => value).map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

const place = (...values: string[]) => values.filter(Boolean).join(", ");

function guideFacts(item: EffiNovelty): [string, string][] {
  return [
    ["ID de guía en Effi", item.guide.id], ["Guía inicial", item.guide.initial], ["Guía de devolución", item.guide.returned],
    ["Estado de la guía", item.guide.state], ["Vigencia", item.guide.active === "1" ? "Vigente" : item.guide.active === "0" ? "Anulada" : ""],
    ["Creación de la guía", effiNoveltyDate(item.guide.created)], ["En proceso desde", effiNoveltyDate(item.guide.processing)],
    ["Sucursal", item.guide.branch], ["Centro de costos", item.guide.costCenter], ["Ubicación de venta", item.guide.saleLocation],
    ["Servicio", item.guide.service], ["Transportadora de la guía", item.guide.carrier], ["Forma de pago", item.guide.payment],
    ["Flete", currency(item.guide.freight)], ["Valor declarado", currency(item.guide.declared)], ["Recaudo", currency(item.guide.cod)], ["Contenido", item.guide.content],
  ];
}

function contactFacts(item: EffiNovelty): [string, string][] {
  return [
    ["Destinatario", item.recipient.name], ["Destino", place(item.recipient.city, item.recipient.region, item.recipient.country)],
    ["Dirección de entrega", item.recipient.address], ["Teléfonos del destinatario", item.recipient.phones],
    ["Remitente", item.sender.name], ["Origen", place(item.sender.city, item.sender.region, item.sender.country)],
    ["Dirección de origen", item.sender.address], ["Teléfonos del remitente", item.sender.phones],
  ];
}

function NoveltyPhoto({ href }: { href: string }) {
  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-link">Ver foto de la novedad</a> : null;
}

export function EffiNoveltyInlineFacts({ item }: { item: EffiNovelty }) {
  return <div className="novelty-inline-facts" aria-label="Información de la novedad">
    <section aria-label="Reporte de Effi">
      {item.clarification ? <p className="novelty-inline-note"><strong>Aclaración</strong> {item.clarification}</p> : null}
      <Facts rows={[
        ["ID de novedad", item.id], ["Tipo", item.typeLabel], ["Guía reportada", item.initial ? "Inicial" : "De devolución"],
        ["Registrada en Effi", effiNoveltyDate(item.recorded)], ["Solucionada", effiNoveltyDate(item.solved)],
        ["Gestiones", item.managementCount], ["Responsable del reporte", item.responsible],
      ]} />
      <NoveltyPhoto href={item.photo} />
    </section>
    <section aria-label="Datos de la guía"><h3>Guía</h3><Facts rows={guideFacts(item)} /></section>
    <section aria-label="Remitente y destinatario"><h3>Remitente y destinatario</h3><Facts rows={contactFacts(item)} /></section>
  </div>;
}

export async function EffiNoveltyDetails({ noveltyKey, guide, writable }: { noveltyKey: string; guide: string; writable: boolean }) {
  const item = await effiNoveltyByKey(noveltyKey, guide).catch(() => null);
  if (!item) return <p role="status" className="warning">No se pudo confirmar el detalle de esta novedad en Effi.</p>;
  const today = bogotaDate();
  const eligible = writable && canSolveEffiNovelty(item);
  const [history, solutions] = await Promise.all([
    item.managementCount === "0" ? [] : effiNoveltyHistory(item).catch(() => null),
    eligible ? effiNoveltyOptions(item, today).catch(() => null) : [],
  ]);
  return <div className="novelty-effi-details">
    <section aria-label="Datos de la novedad en Effi">
      <h3>Estado en Effi</h3>
      <Facts rows={[
        ["Estado", item.stateLabel], ["Novedad", item.reason], ["ID de novedad", item.id], ["Tipo", item.typeLabel],
        ["Transportadora", item.carrier], ["Guía reportada", item.initial ? "Inicial" : "De devolución"], ["Aclaración", item.clarification],
        ["Fecha reportada", effiNoveltyDate(item.at, false)], ["Registrada en Effi", effiNoveltyDate(item.recorded)],
        ["Última gestión en Effi", effiNoveltyDate(item.lastManagement)], ["Solucionada", effiNoveltyDate(item.solved)],
        ["Gestiones", item.managementCount], ["Responsable del reporte", item.responsible],
      ]} />
      <NoveltyPhoto href={item.photo} />
    </section>
    <details><summary>Datos de la guía</summary>
      <Facts rows={guideFacts(item)} />
    </details>
    <details><summary>Remitente y destinatario</summary>
      <Facts rows={contactFacts(item)} />
    </details>
    <section aria-label="Enviar gestión a Effi">
      <h3>Gestionar en Effi</h3>
      {eligible && solutions?.length ? <>
        {!effiSolutionCatalog(item) ? <p className="muted">Opciones verificadas en el historial para este motivo y transportadora. Si falta una opción, selecciónala directamente en Effi.</p> : null}
        <EffiNoveltySolutionForm noveltyKey={item.key} guide={item.number} count={item.managementCount}
          options={solutions} dates={{ min: addDays(today, 1), max: addDays(today, 5) }} recipient={item.recipient} />
      </> :
        <p className="muted">{!writable ? "Esta novedad está asignada a otra persona." : !eligible ? "El estado actual de Effi no admite una nueva solución." :
          solutions ? "Todavía no hay opciones verificadas para este motivo y transportadora. Gestiona este caso en Effi." :
          "No se pudieron consultar las opciones. Vuelve a cargar el detalle."}</p>}
    </section>
    <details open={history?.length ? true : undefined}><summary>Historial de soluciones en Effi</summary>
      {history?.length ? <ul className="novelty-solution-history">{history.map((entry) => <li key={entry.id}>
        <strong>{entry.name || "Solución"} · {entry.state}</strong>
        <Facts rows={[
          ["ID de solución", item.id + "-" + entry.id], ["Descripción", entry.description], ["Registrada", effiNoveltyDate(entry.at)],
          ["Responsable", entry.responsible], ["Fecha de nueva entrega", effiNoveltyDate(entry.deliveryDate)],
          ["Destinatario", entry.nameOfRecipient], ["Dirección", entry.address], ["Teléfonos", entry.phones],
          ["Aprobada", effiNoveltyDate(entry.approvedAt)], ["Rechazada", effiNoveltyDate(entry.rejectedAt)],
          ["Revisó", entry.reviewer], ["Motivo del rechazo", entry.reason],
        ]} />
      </li>)}</ul> : <p className="muted">{history ? "Effi no reporta soluciones registradas." : "No se pudo consultar el historial de Effi."}</p>}
    </details>
  </div>;
}
