import Link from "next/link";
import { configureIdleLimit, openIdleCase } from "@/app/logistics-actions";
import { carrierName, defaultIdleDays, idleAlert, maxIdleDays } from "@/lib/carrier-metrics";
import { idleLimits, monitoredGuides } from "@/lib/carrier-settings";
import { lastCarrierMovement } from "@/lib/effi-insights";
import { canAccess, guideStatus, type LogisticsProfile } from "@/lib/logistics";
import { logisticsAlertCases, shiftItems } from "@/lib/logistics-store";
import { alertCaseTitles, indexAlertCases, linkedAlertCase } from "@/lib/alert-cases";
import { addDays } from "@/lib/format";
import { demo } from "@/lib/store";
import { contactLabel } from "@/lib/shift";
import { PendingSubmit } from "./pending-submit";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

type Alert = NonNullable<ReturnType<typeof idleAlert>>;
type Props = { today: string; query: URLSearchParams };

export async function IdleAlertsView({ today, profile, query }: Props & { profile: LogisticsProfile }) {
  const source = await Promise.all([monitoredGuides(today), idleLimits()]).catch(() => null);
  if (!source) return <p className="warning" role="status">No se pudieron consultar las guías abiertas o sus umbrales. Vuelve a cargar la vista.</p>;
  const [guides, limits] = source;
  const carriers = [...new Set([...guides.map(carrierName), ...limits.keys()])].sort();
  const selected = query.get("transportadora") || "";
  const from = addDays(today, -maxIdleDays);
  const detected: Alert[] = [];
  let failed = 0;
  const candidates = guides.filter((g) => (!selected || carrierName(g) === selected) &&
    idleAlert(g, "", from, today, limits.get(carrierName(g)) ?? defaultIdleDays));
  for (let i = 0; i < candidates.length; i += 6) {
    await Promise.all(candidates.slice(i, i + 6).map(async (guide) => {
      const event = demo ? guide.shipped : await lastCarrierMovement(guide.id, from, today).catch(() => null);
      if (event === null) { failed++; return; }
      const alert = idleAlert(guide, event, from, today, limits.get(carrierName(guide)) ?? defaultIdleDays);
      if (alert) detected.push(alert);
    }));
  }
  const linked = await logisticsAlertCases(detected.flatMap(({ guide }) => [guide.id, guide.number]), alertCaseTitles.actividad)
    .then((cases) => indexAlertCases(cases, alertCaseTitles.actividad)).catch(() => null);
  const alerts = detected.filter(({ guide, last, atLeast }) => !linked || !linkedAlertCase(linked, guide,
    atLeast ? guide.shipped || guide.created.slice(0, 10) : last)?.resolved);
  alerts.sort((a, b) => b.days - a.days || a.guide.id.localeCompare(b.guide.id));
  const pages = Math.max(1, Math.ceil(alerts.length / 25));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(query.get("pagina")) || 1)));
  const visible = alerts.slice((page - 1) * 25, page * 25);
  const refs = visible.flatMap(({ guide }) => [guide.id, guide.number]);
  const caseData = canAccess(profile.role, "pqrs") && refs.length ? await shiftItems(profile, refs).catch(() => null) : null;
  const pageUrl = (n: number) => "/?" + new URLSearchParams({ modulo: "alertas", transportadora: selected, pagina: String(n) });
  return <>
    <form className="filters" action="/">
      <input type="hidden" name="modulo" value="alertas" />
      <label>Transportadora<select name="transportadora" defaultValue={selected}><option value="">Todas</option>{carriers.map((c) => <option key={c}>{c}</option>)}</select></label>
      <button className="button button-outline">Filtrar</button>
    </form>
    {profile.role === "administrador" && carriers.length > 0 ? <details className="log-filter-panel">
      <summary>Configurar días de alerta por transportadora</summary>
      {carriers.map((c) => <form action={configureIdleLimit} key={c} className="filters">
        <input type="hidden" name="carrier" value={c} />
        <label>{c} · Días sin movimiento<input type="number" name="days" min="1" max={maxIdleDays} defaultValue={limits.get(c) ?? defaultIdleDays} required /></label>
        <button className="button button-outline">Guardar</button>
      </form>)}
    </details> : null}
    <Card><CardHeader><div><CardTitle>{alerts.length} {alerts.length === 1 ? "guía requiere" : "guías requieren"} revisión</CardTitle>
      <CardDescription>{demo ? "Demostración" : "Historial de Effi"} · Días calendario al {today}. Umbral inicial de {defaultIdleDays} días.</CardDescription></div></CardHeader>
      <CardContent>
        {failed ? <p className="warning" role="status">Lectura parcial. Quedaron {failed} guías por verificar. Recarga para reintentar.</p> : null}
        {visible.map(({ guide, days, last, atLeast, threshold }) => {
          const cases = caseData?.filter(r => r.title === alertCaseTitles.actividad && (r.guide === guide.id || r.guide === guide.number));
          return <article key={guide.id} className="carrier-alert-row">
            <div><strong>{guide.number}</strong><p className="muted">{carrierName(guide)} · {guide.city} · {guideStatus[guide.state]}</p></div>
            <div><strong>{atLeast ? "Al menos " : ""}{days} días</strong><p className="muted">{atLeast ? "Sin registros desde " : "Última actividad: "}{last} · Umbral {threshold} d</p></div>
            <div className="carrier-alert-links">
              <Link className="text-link" prefetch={false} href={"/?" + new URLSearchParams({ modulo: canAccess(profile.role, "seguimiento") ? "seguimiento" : "guias", guia: guide.id }) + "#expediente-guia"}>Ver guía</Link>
              {cases?.map(r => <div className="alert-case" key={r.id}>
                <Link className="text-link" prefetch={false} href={"/?modulo=pqrs&caso=" + r.id + "#caso-" + r.id}>{r.title} · Continuar caso</Link>
                <small>{r.assigned ? r.assigneeName || "Responsable anterior" : "Por atender en Movimientos trans"} · {contactLabel(r.updated)}</small>
                <span>{r.lastNote || r.state}</span>
                {r.contact ? <small>Próximo contacto · {contactLabel(r.contact)}</small> : null}
              </div>)}
              {cases && !cases.length ? <form action={openIdleCase}>
                <input type="hidden" name="guide" value={guide.id} /><PendingSubmit variant="outline" label="Abrir caso por falta de movimiento" />
              </form> : null}
            </div>
          </article>;
        })}
        {!visible.length ? <p className="empty">{failed ? "Todavía no hay alertas confirmadas." : "Ninguna guía supera el umbral de revisión para esta selección."}</p> : null}
        {!linked || canAccess(profile.role, "pqrs") && refs.length > 0 && !caseData ? <p className="warning">No se pudieron verificar los casos vinculados de Movimientos trans.</p> : null}
        {pages > 1 ? <nav className="carrier-alert-links" aria-label="Páginas de alertas">{page > 1 ? <Link href={pageUrl(page - 1)}>Anterior</Link> : null} Página {page} de {pages} {page < pages ? <Link href={pageUrl(page + 1)}>Siguiente</Link> : null}</nav> : null}
      </CardContent>
    </Card>
  </>;
}
