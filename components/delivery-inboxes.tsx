import Link from "next/link";
import { configurePickupRule } from "@/app/logistics-actions";
import { defaultPickupRule, pickupRules } from "@/lib/pickup-settings";
import { carrierName } from "@/lib/carrier-metrics";
import { monitoredGuides } from "@/lib/carrier-settings";
import { generatedDeliveryGuides, relatedDispatchGuides, originalGuideEvents, effiPeriod } from "@/lib/effi-insights";
import { canAccess, guideStatus, type LogisticsProfile, type Guide } from "@/lib/logistics";
import { logisticsAlertCases, logisticsData } from "@/lib/logistics-store";
import { alertCaseTitles, indexAlertCases, linkedAlertCase } from "@/lib/alert-cases";
import { calendarDays, carrierReceived, pickupBusinessDays } from "@/lib/delivery-alerts";
import { addDays, validDate } from "@/lib/format";
import { demo } from "@/lib/store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { IdleAlertsView } from "./carrier-operations";

const inboxes = { actividad: "Sin movimiento", vencidas: "Entregas vencidas", recogidas: "Verificar recogida" } as const;
type Inbox = keyof typeof inboxes;
type Props = { today: string; query: URLSearchParams };

export function GuideAlerts(props: Props & { profile: LogisticsProfile }) {
  const key = props.query.get("bandeja") ?? "";
  const inbox: Inbox = Object.hasOwn(inboxes,key) ? key as Inbox : "actividad";
  return <><nav className="log-segments" aria-label="Bandejas de alertas">{Object.entries(inboxes).map(([id,label]) =>
    <Link key={id} href={"/?modulo=alertas&bandeja="+id} prefetch={false} aria-current={inbox === id ? "page" : undefined}>{label}</Link>)}</nav>
    {inbox === "actividad" ? <IdleAlertsView {...props} /> : <DeliveryInbox {...props} inbox={inbox} />}</>;
}

function AlertLinks({ guide, profile, existing, inbox }: { guide: Guide; profile: LogisticsProfile; existing?: string; inbox: Exclude<Inbox,"actividad"> }) {
  const caseUrl = existing ? "/?" + new URLSearchParams({ modulo: "pqrs", caso: existing }) + "#caso-" + existing :
    "/?" + new URLSearchParams({ modulo: "pqrs", nuevo: "1", guia: guide.id, alerta: inbox }) + "#nuevo-caso";
  return <div className="carrier-alert-links">
    <Link className="text-link" prefetch={false} href={"/?" + new URLSearchParams({ modulo: canAccess(profile.role, "seguimiento") ? "seguimiento" : "guias", guia: guide.id }) + "#expediente-guia"}>Ver guía</Link>
    {canAccess(profile.role, "pqrs") ? <Link className="button button-outline" prefetch={false} href={caseUrl}>{existing ? "Continuar caso" : "Crear caso en Movimientos trans"}</Link> : null}
  </div>;
}

type DeliveryRow = { guide: Guide; days: number; detail: string; urgent?: boolean };

async function DeliveryInbox({ inbox, today, query, profile }: Props & { inbox: Exclude<Inbox,"actividad">; profile: LogisticsProfile }) {
  const pickup = inbox === "recogidas";
  const month = query.get("periodo") || "";
  const period = effiPeriod(today,month,today.slice(0,7));
  const from = month ? period.from : addDays(today,-29);
  const to = month ? period.to : today;
  const selected = query.get("transportadora") || "";
  const clock = new Intl.DateTimeFormat("es-CO",{ timeZone:"America/Bogota",hour:"2-digit",minute:"2-digit",hourCycle:"h23" }).format(new Date());
  const data = await Promise.all([
    demo ? logisticsData([], { guides:true }).then((d) => d.guides) : pickup ? relatedDispatchGuides(from,to) :
      Promise.all([monitoredGuides(today),generatedDeliveryGuides(today)]).then((groups) => groups.flat()),
    pickup ? pickupRules() : new Map<string, typeof defaultPickupRule>(),
  ]).catch(() => null);
  if (!data) return <p role="status" className="warning">No se pudo confirmar la información de esta bandeja. Vuelve a consultar.</p>;
  const [guides,rules] = data;
  const candidates = [...new Map(guides.map((guide) => [guide.id, guide])).values()].filter((g) => g.active && !["4","5","6","7","9"].includes(g.state) &&
    (pickup ? g.relation && g.dispatchDate && g.dispatchDate >= from && g.dispatchDate <= to :
      g.expectedDelivery && validDate(g.expectedDelivery) && g.expectedDelivery < today));
  const carriers = [...new Set([...candidates.map(carrierName), ...rules.keys()])].sort();
  const detected: DeliveryRow[] = [];
  let failed = 0;
  const filtered = candidates.filter((g) => !selected || carrierName(g) === selected);
  async function evaluate(g: Guide) {
    if (pickup) {
      if (["2","3","8","9"].includes(g.state)) return;
      const rule = rules.get(carrierName(g)) ?? defaultPickupRule;
      const days = pickupBusinessDays(g.dispatchDate!,today,clock,rule.cutoff);
      if (days < rule.days) return;
      const events = demo ? [] : await originalGuideEvents(g.id,g.created.slice(0,10),today);
      if (!carrierReceived(events)) detected.push({guide:g,days,urgent:days > rule.days,detail:"Relación "+g.relation+" · Salida "+g.dispatchDate});
    } else detected.push({guide:g,days:calendarDays(g.expectedDelivery!,today),detail:"Entrega esperada · "+g.expectedDelivery});
  }
  for (let i=0;i<filtered.length;i+=5) {
    await Promise.all(filtered.slice(i,i+5).map((g) => evaluate(g).catch(() => {
      failed++;
    })));
  }
  const cases = await logisticsAlertCases(detected.flatMap(({ guide }) => [guide.id, guide.number]), alertCaseTitles[inbox])
    .then((records) => indexAlertCases(records, alertCaseTitles[inbox])).catch(() => null);
  const caseFor = (guide: Guide) => cases && linkedAlertCase(cases, guide, (pickup ? guide.dispatchDate : guide.expectedDelivery) ?? "");
  const rows = detected.filter(({ guide }) => !caseFor(guide)?.resolved);
  rows.sort((a,b) => Number(Boolean(b.urgent))-Number(Boolean(a.urgent)) || b.days-a.days || a.guide.number.localeCompare(b.guide.number));
  const pages = Math.max(1,Math.ceil(rows.length/25));
  const page = Math.max(1,Math.min(pages, Math.floor(Number(query.get("pagina")) || 1)));
  const visible = rows.slice((page-1)*25,page*25);
  const url = (n:number) => "/?"+new URLSearchParams({modulo:"alertas",bandeja:inbox,transportadora:selected,periodo:month,pagina:String(n)});
  return <>
    <form action="/" className="filters"><input type="hidden" name="modulo" value="alertas"/><input type="hidden" name="bandeja" value={inbox}/>
      <label>Transportadora<select name="transportadora" defaultValue={selected}><option value="">Todas</option>{carriers.map((c) => <option key={c}>{c}</option>)}</select></label>
      {pickup ? <label>Mes de salida · vacío para últimos 30 días<input type="month" min="2020-01" max={today.slice(0,7)} name="periodo" defaultValue={month}/></label> : null}
      <button className="button button-outline">Filtrar</button>
    </form>
    {pickup && profile.role === "administrador" && carriers.length ? <details className="log-filter-panel"><summary>Configurar plazo y horario por transportadora</summary>
      {carriers.map((c) => { const rule = rules.get(c) ?? defaultPickupRule;
        return <form className="filters" key={c} action={configurePickupRule}><input type="hidden" name="carrier" value={c}/>
          <label>{c} · Días hábiles<input name="days" type="number" min={1} max={30} required defaultValue={rule.days}/></label>
          <label>Hora de corte en Bogotá<input type="time" name="cutoff" required defaultValue={rule.cutoff}/></label>
          <button className="button button-outline">Guardar</button></form>;})}</details> : null}
    <Card><CardHeader><div><CardTitle>{inboxes[inbox]} · {rows.length}</CardTitle>
      <CardDescription>{pickup ? "Salidas del "+from+" al "+to+". Revisión al cumplir el plazo hábil y prioridad alta un día hábil después. Se excluyen sábados, domingos y festivos nacionales." :
        "Guías abiertas cuya fecha de entrega esperada en Effi ya pasó."} · {demo ? "Demostración" : "Effi"}</CardDescription></div></CardHeader>
      <CardContent>{failed > 0 ? <p className="warning">Historial incompleto para {failed} guías. Vuelve a consultar.</p> : null}
        {visible.map(({guide,days,detail,urgent}) => <article className="carrier-alert-row" key={guide.id}>
          <div><strong>Guía {guide.number}</strong><p className="muted">{carrierName(guide)} · {guide.city} · {guideStatus[guide.state] || guide.status || "Sin estado"}</p></div>
          <div>{urgent ? <span className="warning">Prioridad alta </span> : null}<strong>{days+" "+(days===1?"día":"días")+(pickup ? (days===1?" hábil":" hábiles") : " de retraso")}</strong><p className="muted">{detail}</p></div>
          <AlertLinks guide={guide} profile={profile} existing={caseFor(guide)?.id} inbox={inbox}/></article>)}
        {!visible.length ? <p className="empty">{failed ? "No hay alertas confirmadas en la lectura disponible." : "Sin guías para esta selección."}</p> : null}
        {!cases ? <p className="warning">No se pudieron consultar los casos vinculados.</p> : null}
        {pages>1 ? <nav className="carrier-alert-links" aria-label="Páginas de alertas">{page>1 ? <Link href={url(page-1)}>Anterior</Link> : null} Página {page} de {pages} {page<pages ? <Link href={url(page+1)}>Siguiente</Link> : null}</nav> : null}
      </CardContent></Card></>;
}
