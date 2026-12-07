import Link from "next/link";
import Image from "next/image";
import { cache, Suspense, type CSSProperties } from "react";
import { Inbox, Package, UserRound, X } from "lucide-react";
import { refreshEffiReturns, updateNoveltyManagement } from "@/app/logistics-actions";
import { LatestManagementNote, ManagementFeedback, ManagementHistory, ManagementUpdateFields } from "@/components/management-history";
import { caseOwner, CaseStatus, ManagementArchiveTools } from "@/components/case-queues";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TrackingJourney, type TrackingEvent } from "@/components/tracking-journey";
import { EffiNoveltyDetails, EffiNoveltyInlineFacts, effiNoveltyDate } from "@/components/effi-novelty-details";
import { effiNoveltyStates } from "@/lib/effi-novelty";
import { effiDispatches, effiGuideHistory, effiTrackingOrigin, returnIndicator } from "@/lib/effi-insights";
import { effiPeriod, effiRange, readReturnSnapshot } from "@/lib/effi-return-snapshots";
import { boardGuideDeparture, isOpenManagement, labels, matchesCaseSearch, returnReasons, unclassifiedReturn, workflow, type Guide, type LogisticsProfile, type Module, type WorkRecord } from "@/lib/logistics";
import { logisticsFinishedCases, logisticsNoveltyCases, logisticsRecipientRefs, logisticsRecords, returnReasonCounts, seenShiftNotices } from "@/lib/logistics-store";
import { isNoveltyCase, linkedNoveltyCases, manualNoveltyMarker, noveltyMarkers, noveltySourceLabel, reportedNovelties, searchReportedNovelties } from "@/lib/novelty-management";
import { ManagementSubmission } from "@/components/management-history";
import { PendingSubmit } from "./pending-submit";
import { shiftNoticeUrl } from "@/lib/shift";
import { ShiftNoticeButton, ShiftNoticeTabs } from "./shift-notices";
import { destinationKey } from "@/lib/destination-coverage";
import { bogotaDate, number } from "@/lib/format";
import { database, demo } from "@/lib/store";

const percent = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const dateLabel = (date: string) => date.slice(0, 10).split("-").reverse().join("/");
const monthLabel = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
const consultationTime = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota", dateStyle: "short", timeStyle: "short",
});

function link(query: URLSearchParams, key: string, value: string) {
  const next = new URLSearchParams(query);
  next.delete("aviso");
  next.set(key, value);
  return "/?" + next.toString() + "#effi-consulta";
}

const returnsForMonth = cache(async (month: string, from: string, to: string, inProgress: boolean) => {
  if (demo) return null;
  const saved = await readReturnSnapshot(database(), month).catch(() => null);
  const snapshot = saved?.payload.from === from &&
    (inProgress || (saved.payload.to === to && bogotaDate(saved.at) > to)) ? saved : null;
  return Array.isArray(snapshot?.payload.carriers) ? snapshot.payload :
    await returnIndicator(from, to).catch(() => null) ?? snapshot?.payload ?? null;
});

export function EffiReturns({ today, query }: { today: string; query: URLSearchParams }) {
  const month = query.get("periodo") ?? "";
  const current = effiPeriod(today, today.slice(0, 7));
  const selected = effiPeriod(today, month, current.month);
  const previous = effiPeriod(selected.from);
  const from = query.get("desde") ?? "";
  const to = query.get("hasta") ?? "";
  const range = effiRange(today, from, to);
  return <>
    <Suspense fallback={<p className="muted">Consultando devoluciones en Effi…</p>}>
      <EffiReturnComparison previous={previous} selected={selected} currentMonth={current.month} />
    </Suspense>
    <Card id="effi-consulta">
      <CardHeader><CardTitle>Consultar otro mes</CardTitle></CardHeader>
      <CardContent>
        <form className="filters" action="/#effi-consulta">
          <input type="hidden" name="modulo" value="devoluciones" />
          {["motivo", "desde", "hasta"].map((key) => {
            const value = query.get(key);
            return value ? <input key={key} type="hidden" name={key} value={value} /> : null;
          })}
          <label>Mes del indicador<input type="month" name="periodo" min="2020-01" max={current.month} defaultValue={selected.month} required /></label>
          <Button type="submit" variant="outline">Consultar mes</Button>
          {!demo ? <Button type="submit" formAction={refreshEffiReturns}>Actualizar en Effi</Button> : null}
        </form>
        {!demo ? <p className="coverage-source-note muted">Corte diario del mes actual a las 8:00 a. m. (Bogotá).</p> : null}
      </CardContent>
    </Card>
    <Card id="rango-devoluciones">
      <CardHeader><div><CardTitle>Porcentaje por rango de fechas</CardTitle>
        <CardDescription>Incluye las fechas de inicio y fin de la consulta.</CardDescription></div></CardHeader>
      <CardContent>
        <form className="filters" action="/#rango-devoluciones">
          <input type="hidden" name="modulo" value="devoluciones" />
          {month ? <input type="hidden" name="periodo" value={month} /> : null}
          {query.get("motivo") ? <input type="hidden" name="motivo" value={query.get("motivo") ?? ""} /> : null}
          <label>Desde<input type="date" name="desde" max={today} defaultValue={from || selected.from} required /></label>
          <label>Hasta<input type="date" name="hasta" max={today} defaultValue={to || selected.to} required /></label>
          <Button type="submit">Consultar porcentaje</Button>
        </form>
        {range ? <Suspense key={range.from + range.to} fallback={<p className="muted return-range-message" role="status">Consultando este rango en Effi…</p>}>
          <RangeReturns {...range} />
        </Suspense> : from || to ? <p className="message return-range-message" role="status">Elige dos fechas válidas con el inicio igual o anterior al fin. El rango puede llegar hasta hoy.</p> : null}
      </CardContent>
    </Card>
  </>;
}

async function RangeReturns({ from, to }: { from: string; to: string }) {
  const result = demo ? null : await returnIndicator(from, to).catch(() => null);
  return <div className="return-range-result" role="status">
    <div><span className="currency">EFFI</span><strong>{result && result.guides > 0 ? percent.format(result.rate) + " %" : "—"}</strong></div>
    <p><b>{dateLabel(from)} al {dateLabel(to)}</b><span>{result ? `${number(result.returned)} devoluciones · ${number(result.guides)} guías Effi`
      : demo ? "El porcentaje para este rango está disponible con una sesión real." : "Effi no entregó el indicador para este rango."}</span>
      {result?.stale ? <small>Effi marcó el corte como desactualizado.</small> : null}</p>
  </div>;
}

export async function ReturnReasonsPanel({ today, month, reason }: { today: string; month: string; reason: string }) {
  const period = effiPeriod(today, month, today.slice(0, 7));
  const breakdown = await returnReasonCounts(period.from, period.to).catch(() => null);
  const counts = new Map(breakdown?.map((item) => [item.reason, item.count]));
  const categories = [...returnReasons, unclassifiedReturn].map((key, index) => ({
    key, label: key === unclassifiedReturn ? "Sin clasificar" : key, tone: index, count: counts.get(key) ?? 0,
  }));
  const total = breakdown?.reduce((sum, { count }) => sum + count, 0) ?? 0;
  const linkTo = (filter: string) => {
    const query = new URLSearchParams({ modulo: "devoluciones", periodo: period.month });
    if (filter) query.set("motivo", filter);
    return "/?" + query + "#motivos-devolucion";
  };
  return <Card id="motivos-devolucion" className="prototype-panel">
    <CardHeader>
      <div><CardTitle>Motivos de devolución</CardTitle><CardDescription>{periodName(period)} · Guías devueltas en el corte sincronizado</CardDescription></div>
      {breakdown ? <span className="tag">{number(total)} {total === 1 ? "guía" : "guías"}</span> : null}
    </CardHeader>
    <CardContent>
      {total ? <nav className="return-reason-segments" aria-label="Filtrar por motivo de devolución">
        {categories.map(({ key, label, tone, count }) => <Link key={key}
          className={"return-reason-segment reason-tone-" + tone} style={{ flexGrow: count }} data-empty={count === 0}
          aria-current={key === reason ? "true" : undefined} prefetch={false} href={linkTo(key === reason ? "" : key)}>
          <strong>{number(count)}</strong><span>{label}</span>
        </Link>)}
      </nav> : <p className="muted">{breakdown ? "No hay devoluciones sincronizadas para este mes." : "No se pudo consultar la clasificación de devoluciones."}</p>}
      {reason ? <Link className="text-link" href={linkTo("")} prefetch={false}>Quitar filtro por motivo</Link> : null}
      {total ? <p className="muted coverage-source-note">Usa el botón de la columna Motivo en el <Link className="text-link" href="#listado-guias">listado de devoluciones</Link> para registrar o corregir la causa.</p> : null}
    </CardContent>
  </Card>;
}

type ReturnPeriod = ReturnType<typeof effiPeriod>;
type ReturnResult = Awaited<ReturnType<typeof returnsForMonth>>;
const periodName = (period: ReturnPeriod) => monthLabel.format(new Date(period.from));
const carrierArt = new Map([
  ["inter rapidisimo", { file: "inter-rapidisimo", height: 64 }],
  ["coordinadora", { file: "coordinadora", height: 54 }],
]);

function ReturnMetric({ title, tone, period, result }: { title: string; tone: string; period: ReturnPeriod; result: ReturnResult }) {
  return <Card className={"return-metric " + tone}>
    <CardHeader><div><CardTitle>{title}</CardTitle><CardDescription>{periodName(period)}</CardDescription></div><span className="currency">EFFI</span></CardHeader>
    <CardContent>
      <strong className="effi-returns-rate">{result ? percent.format(result.rate) + " %" : "—"}</strong>
      <p>{result ? <> {number(result.returned)} devoluciones · {number(result.guides)} guías Effi</> :
        demo ? "Disponible con una sesión real." : "Effi no entregó el indicador."}</p>
      {result?.inProgress !== undefined ? <small>{number(result.inProgress)} guías en proceso</small> : null}
      <small>Corte del {dateLabel(result?.from ?? period.from)} al {dateLabel(result?.to ?? period.to)}
        {result?.stale ? " · Effi marcó el corte como desactualizado" : ""}</small>
    </CardContent>
  </Card>;
}

async function EffiReturnComparison({ previous, selected, currentMonth }: {
  previous: ReturnPeriod; selected: ReturnPeriod; currentMonth: string;
}) {
  const [closed, open] = await Promise.all([
    returnsForMonth(previous.month, previous.from, previous.to, false),
    returnsForMonth(selected.month, selected.from, selected.to, selected.month === currentMonth),
  ]);
  const monthIsCurrent = selected.month === currentMonth;
  const carrierNames = new Map(["Inter Rapidísimo", "Coordinadora"].map((name) => [destinationKey(name), name]));
  for (const result of [closed, open]) for (const { name } of result?.carriers ?? []) {
    if (!carrierNames.has(destinationKey(name))) carrierNames.set(destinationKey(name), name);
  }
  return <>
    <div className="effi-returns-grid">
      <ReturnMetric title="Tasa de devolución · Mes pasado" tone="return-closed" period={previous} result={closed} />
      <ReturnMetric title={monthIsCurrent ? "Tasa de devolución · Mes actual" : "Tasa de devolución · Mes consultado"}
        tone="return-current" period={selected} result={open} />
    </div>
    <Card className="prototype-panel return-carrier-panel">
      <CardHeader><div><CardTitle>Por transportadora</CardTitle>
        <CardDescription>Devoluciones a origen sobre guías Effi de la transportadora.</CardDescription></div></CardHeader>
      <CardContent><ul className="return-carriers">
        {[...carrierNames].map(([key, name]) => {
          const past = closed?.carriers?.find((item) => destinationKey(item.name) === key);
          const present = open?.carriers?.find((item) => destinationKey(item.name) === key);
          const delta = past && present ? Math.round((present.rate - past.rate) * 100) / 100 : null;
          const art = carrierArt.get(key);
          return <li key={key} data-carrier={key} data-carrier-art={art ? "" : undefined}>
            <div className="return-carrier-heading"><h3>{art ? <>
              <span className="sr-only">{name}</span>
              <Image src={`/transportadoras/${art.file}-rendimiento.webp`} width={300} height={art.height} alt="" unoptimized />
            </> : name}</h3>{delta !== null ?
              <span className={"tag return-carrier-delta " + (delta < 0 ? "down" : delta > 0 ? "up" : "")}>
                {delta === 0 ? "Sin variación" : (delta > 0 ? "↑ +" : "↓ −") + percent.format(Math.abs(delta)) + " pp"}
              </span> : null}</div>
            <div className="return-carrier-periods">
              <div className="return-carrier-present">
                <div className="return-carrier-ring" style={{ "--return-rate": `${present?.rate ?? 0}%` } as CSSProperties}>
                  <Package size={17} aria-hidden="true" />
                  <strong className="return-carrier-rate">{present ? percent.format(present.rate) + " %" : "—"}</strong>
                  <span>{monthIsCurrent ? "Mes actual" : "Mes consultado"}</span>
                </div>
                <small>{present ? `${number(present.returned)} de ${number(present.guides)} guías` : "Sin datos en este corte"}</small>
              </div>
              <div className="return-carrier-previous">
                <span>Mes anterior</span>
                <strong className="return-carrier-rate">{past ? percent.format(past.rate) + " %" : "—"}</strong>
                <small>{past ? `${number(past.returned)} de ${number(past.guides)} guías` : "Sin datos en este corte"}</small>
              </div>
            </div>
            {art ? <div className="return-carrier-scene">
              <Image src={`/transportadoras/${art.file}-camion.webp`} width={620} height={232} alt="" unoptimized />
            </div> : null}
          </li>;
        })}
      </ul></CardContent>
    </Card>
  </>;
}

export async function TrackingTimeline({ guide, today, query, records, recentHistory, departure }: {
  guide: Guide; today: string; query: URLSearchParams; records: Promise<WorkRecord[]>;
  recentHistory: Promise<Awaited<ReturnType<typeof effiGuideHistory>> | null>;
  departure: Promise<string>;
}) {
  const requested = Number(query.get("paginaEffi"));
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 1000 ? requested : 1;
  const readHistory = (number: number) => demo ? Promise.resolve(null) : effiGuideHistory(guide, today, number).catch(() => null);
  const historyRequest = page === 1 ? recentHistory : readHistory(page);
  const [history, recent, fallbackOrigin, linked, dispatchDate] = await Promise.all([
    historyRequest,
    recentHistory,
    !demo && !guide.origin ? effiTrackingOrigin(guide.id).catch(() => "") : "",
    page === 1 ? records : [],
    page === 1 ? departure : "",
  ]);
  const origin = guide.origin || fallbackOrigin;
  const latest = recent?.rows.toSorted((a, b) => b.at.localeCompare(a.at)).find(({ state }) => state);
  const basic = [
    { at: guide.created, title: "Guía creada", source: "Effi", registered: "Effi" },
    { at: boardGuideDeparture({ ...guide, dispatchDate }), title: "Salida registrada", source: "Effi", registered: "Effi",
      detail: dispatchDate ? "Fecha de la relación de despacho." : "Fecha de envío reportada por Effi." },
  ];
  const events = linked.map((record) => ({
    at: new Date(record.at).toISOString(), title: record.type.startsWith("event:") ? record.state : record.title,
    source: record.type.startsWith("event:") ? "Gestión interna" : labels[record.type as Module] ?? "Gestión interna",
    registered: "Gestión interna · " + consultationTime.format(new Date(record.at)), detail: record.detail,
  }));
  const createdAt = Date.parse(guide.created);
  const eventOrder = (at: string) => {
    if (at.length !== 10) return Date.parse(at);
    const dayStart = Date.parse(at + "T00:00:00-05:00");
    return guide.created.startsWith(at) && Number.isFinite(createdAt) ? Math.max(dayStart, createdAt) : dayStart;
  };
  const lines: TrackingEvent[] = [
    ...(page === 1 ? [...basic, ...events] : []),
    ...(history?.rows.map(({ at, state, globalState, returned }) => ({
      at, title: state || globalState || "Cambio de estado",
      source: state ? returned ? "Transportadora · devolución" : "Transportadora" : "Estado global de Effi",
      registered: "Historial de Effi",
      detail: state && globalState && state !== globalState ? "Estado global en Effi · " + globalState : "",
    })) ?? []),
  ].filter(({ at }) => at).sort((a, b) => eventOrder(a.at) - eventOrder(b.at)).map((item) => {
    const instant = new Date(item.at);
    const hasTime = item.at.length > 10 && Number.isFinite(instant.valueOf()) && /(?:Z|[+-]\d{2}:\d{2})$/.test(item.at);
    return { ...item, date: dateLabel(hasTime ? bogotaDate(instant) : item.at),
      at: hasTime ? consultationTime.format(instant) : [dateLabel(item.at), item.at.slice(11, 16)].filter(Boolean).join(" ") };
  });
  const status = latest ? "Último estado de transportadora · " + latest.state +
    (latest.returned ? " · guía de devolución" : "") : recent ? "Effi no reportó movimientos de transportadora para el período consultado." :
    demo ? "Recorrido de demostración." : "Historial de transportadora no disponible.";
  return <TrackingJourney key={guide.id + ":" + page} events={lines} number={guide.number} carrier={guide.carrier}
    route={origin && guide.city ? origin + " → " + guide.city : guide.city} status={status} relation={guide.relation}>
      {history && (page > 1 || page < history.pages && page < 1000) ? <div className="log-links">
        {page > 1 ? <Link className="text-link" href={link(query, "paginaEffi", String(page - 1))} prefetch={false}>Anterior</Link> : null}
        {page < history.pages && page < 1000 ? <Link className="text-link" href={link(query, "paginaEffi", String(page + 1))} prefetch={false}>Siguiente</Link> : null}
      </div> : null}
  </TrackingJourney>;
}

export async function EffiOperations({ kind, today, query, showCases, showTracking, profile, users, inShift = false }: {
  kind: "novedades" | "despachos"; today: string; query: URLSearchParams; showCases: boolean; showTracking: boolean;
  profile: LogisticsProfile; users: LogisticsProfile[]; inShift?: boolean;
}) {
  const rawPage = Number(query.get("paginaEffi"));
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 1000 ? rawPage : 1;
  if (kind === "despachos") {
    const data = demo ? null : await effiDispatches(today, page).catch(() => null);
    return <Card id="effi-consulta">
      <CardHeader><div><CardTitle>Relaciones de despacho vigentes</CardTitle>
        {data ? <CardDescription>{dateLabel(data.from)} al {dateLabel(today)} · {number(data.total)} registros en Effi</CardDescription> : null}</div></CardHeader>
      {data?.rows.length ? <CardContent>{data.rows.map((row) => <div className="log-line" key={row.key}>
        <strong>{row.route || "Ruta sin nombre"}</strong><span>{[row.number, row.documents + " documentos", row.packages + " paquetes"].join(" · ")}</span>
        <time className="muted">{dateLabel(row.at)} {row.at.slice(11, 19)}</time></div>)}</CardContent>
        : <CardContent><p className="muted">{data ? "Sin registros en este corte." : demo ? "Consulta disponible en una sesión real." : "No se pudo consultar Effi. Intenta de nuevo."}</p></CardContent>}
      {data && (page > 1 || page < Math.min(data.pages, 1000)) ? <CardContent className="log-links">
        {page > 1 ? <Link className="button button-outline" href={link(query, "paginaEffi", String(page - 1))} prefetch={false}>Anterior</Link> : null}
        {page < Math.min(data.pages, 1000) ? <Link className="button button-outline" href={link(query, "paginaEffi", String(page + 1))} prefetch={false}>Siguiente</Link> : null}
      </CardContent> : null}
      <CardContent><Link className="text-link" href={link(query, "consulta", "")} prefetch={false}>Cerrar consulta</Link></CardContent>
    </Card>;
  }
  const filter = query.get("vistaNovedad");
  const view = !inShift && (filter === "mios" || filter === "finalizadas") ? filter : "sintomar";
  const personal = view === "mios";
  const closed = view === "finalizadas";
  const managed = personal || closed;
  const chosenState = query.get("estadoEffi") ?? "";
  const effiState = !managed && !inShift && Object.hasOwn(effiNoveltyStates, chosenState) ? chosenState : "1";
  const showEffiDetails = showCases && !inShift;
  const personalSearch = inShift ? "" : query.get("buscarCaso")?.trim().slice(0, 120) ?? "";
  const archivePage = Math.min(10000, Math.max(1, Math.trunc(Number(query.get("paginaFinalizados"))) || 1));
  const names = new Map(users.map(({ id, name }) => [id, name]));
  const selectedId = query.get("novedadCaso");
  const newCase = showCases && query.get("nuevaNovedad") === "1";
  const [data, mine, focused, archive] = await Promise.all([
    !managed ? (personalSearch ? searchReportedNovelties(today, page, personalSearch, effiState, showEffiDetails) :
      reportedNovelties(today, page, effiState, showEffiDetails)).catch(() => null) : null,
    showCases && personal ? logisticsNoveltyCases(profile.id, noveltyMarkers) : [],
    showCases && selectedId ? logisticsRecords(["pqrs"], { recordId: selectedId }) : [],
    showCases && closed ? logisticsFinishedCases("pqrs", archivePage, personalSearch, noveltyMarkers) : null,
  ]);
  const reportKey = query.get("novedad") ?? "", reportGuide = query.get("novedadGuia") ?? "";
  const refs = [...new Set([...(data?.rows.map(({ number }) => number) ?? []), ...(!managed && reportKey ? [reportGuide] : [])].filter(Boolean))];
  const cases = showCases && refs.length ? linkedNoveltyCases(await logisticsRecords(["pqrs"], { guideRefs: refs })) : new Map<string, WorkRecord>();
  const ownRecord = newCase ? undefined : focused.find((item) => isNoveltyCase(item) &&
    (!personal || item.assigned === profile.id) && (!managed || isOpenManagement("pqrs", item.state) !== closed));
  const report = showCases ? data?.rows.find((row) => row.key === reportKey && row.number === reportGuide) : undefined;
  const direct = showCases && !managed && !newCase && reportKey && reportGuide ? { key: reportKey, number: reportGuide } : undefined;
  const record = ownRecord ?? (direct ? cases.get(direct.number + ":" + direct.key) : undefined);
  const selected = Boolean(newCase || record || direct);
  const matchingContacts = personal && personalSearch ? await logisticsRecipientRefs(personalSearch, mine.map(({ guide }) => guide)) : new Set<string>();
  const matching = mine.filter((item) => matchingContacts.has(item.guide) || matchesCaseSearch(personalSearch, item.title, item.guide, item.id,
    ...item.detail.split(/\r?\n/).filter((line) => /^(Nombre del cliente|Teléfono):/i.test(line))));
  const visible = archive?.rows ?? matching.filter((item) => isOpenManagement("pqrs", item.state));
  const noticeKey = ({ number, key }: { number: string; key: string }) => number + ":" + key;
  const pending = data?.rows.filter((row) => {
    const item = cases.get(noticeKey(row));
    return !item || !item.assigned && isOpenManagement("pqrs", item.state);
  }) ?? [];
  const viewed = inShift && query.get("avisos") === "vistos";
  const seen = inShift ? await seenShiftNotices(profile.id, "novedades", pending.map(noticeKey)) : new Set<string>();
  const reportRows = inShift ? pending.filter((row) => seen.has(noticeKey(row)) === viewed) : effiState === "1" ? pending : data?.rows ?? [];
  const location = (extra: Record<string, string> = {}, anchor = "effi-consulta") =>
    "/?" + new URLSearchParams({ modulo: "novedades", vistaNovedad: view, paginaEffi: String(page),
      ...(effiState !== "1" ? { estadoEffi: effiState } : {}), ...(personalSearch ? { buscarCaso: personalSearch } : {}),
      ...(closed && archivePage > 1 ? { paginaFinalizados: String(archivePage) } : {}), ...extra }) + "#" + anchor;
  const board = <Card id="effi-consulta" className="operation-panel">
    <CardHeader><div><CardTitle>{closed ? "Novedades finalizadas" : personal ? "Mis casos de Novedades" :
      viewed ? "Novedades vistas" : effiState !== "1" ? effiNoveltyStates[effiState] : "Novedades por tomar"}</CardTitle>
      {managed ? <CardDescription>{closed ? "Gestiones finalizadas por el equipo." : "Novedades pendientes asignadas a ti."}</CardDescription>
        : data ? <CardDescription>{dateLabel(data.from)} al {dateLabel(today)} · {number(reportRows.length)} en esta página{demo ? " · Demostración" : ""}</CardDescription> : null}</div>
      {showCases ? <Link className="button button-primary" href={location({ nuevaNovedad: "1" }, "detalle-novedad")} prefetch={false}>Registrar nuevo caso</Link> : null}</CardHeader>
    <CardContent>
      {inShift ? <ShiftNoticeTabs type="novedades" seen={viewed} /> : <nav className="log-segments management-views" aria-label="Bandeja de Novedades">
        <Link href="/?modulo=novedades#effi-consulta" aria-current={!managed ? "page" : undefined} prefetch={false}><Inbox size={16} aria-hidden="true" />Por tomar</Link>
        {showCases ? <Link href="/?modulo=novedades&vistaNovedad=mios#effi-consulta" className="my-cases-link" aria-current={personal ? "page" : undefined} prefetch={false}>
          <UserRound size={16} aria-hidden="true" />Mis casos de Novedades</Link> : null}
        {showCases ? <Link href="/?modulo=novedades&vistaNovedad=finalizadas#effi-consulta" aria-current={closed ? "page" : undefined} prefetch={false}>Finalizadas</Link> : null}
      </nav>}
      {inShift ? null : <ManagementFeedback notice={query.get("aviso")} />}
      {!inShift && !managed ? <form className="novelty-search" action="/#effi-consulta" key={personalSearch}>
        <input name="modulo" type="hidden" value="novedades" />
        <label>Buscar casos Effi<input type="search" name="buscarCaso" placeholder="Guía, teléfono o nombre del cliente" maxLength={120} defaultValue={personalSearch} /></label>
        <label>Estado en Effi<select name="estadoEffi" defaultValue={effiState}>
          {Object.entries(effiNoveltyStates).map(([state, label]) => <option key={state} value={state}>{label}</option>)}
        </select></label>
        <Button type="submit" variant="outline">Buscar</Button>
        {personalSearch ? <Link className="text-link" href={location({ buscarCaso: "", paginaEffi: "1" })}>Limpiar búsqueda</Link> : null}
      </form> : null}
      {data && "limited" in data && data.limited ? <p className="muted">La búsqueda revisó las primeras 12 páginas de reportes de Effi.</p> : null}
      {managed ? <ManagementArchiveTools route={new URLSearchParams({ modulo: "novedades", vistaNovedad: view })}
        placeholder="Guía, teléfono o nombre del cliente" label={closed ? "Buscar novedades finalizadas" : "Buscar mis novedades"}
        anchor="effi-consulta" search={personalSearch} page={closed ? archivePage : 1} hasMore={archive?.hasMore ?? false} /> : null}
      {managed ? visible.length ? <ul className="operation-list case-queue-list">{visible.map((item) => <li key={item.id} data-selected={record?.id === item.id}>
        <div className="operation-identity"><span className="case-guide">Guía {item.guide}</span><strong>{item.title}</strong>
          <small>{item.detail.includes(manualNoveltyMarker) ? "Registro manual" : "Reporte de Effi"}</small>
          <small>Última actualización <time dateTime={item.updated}>{consultationTime.format(new Date(item.updated))}</time></small></div>
        <div className="management-row-status"><CaseStatus type="pqrs" state={item.state} /><small>{caseOwner(item, profile.id, names)}</small></div>
        <div className="operation-actions">{!closed ? <QuickNoveltyStatus record={item} search={personalSearch} page={page} view={view} /> : null}
        <Link className="button button-outline" href={location({ novedadCaso: item.id }, "detalle-novedad")} prefetch={false}
          aria-current={record?.id === item.id ? "true" : undefined}>{closed ? "Ver gestión" : "Continuar gestión"}</Link>
        </div>
      </li>)}</ul> : <p className="empty">{personalSearch ? "No hay casos que coincidan con la búsqueda." : closed ? "Aún no hay gestiones finalizadas." : "No tienes casos por gestionar."}</p>
      : reportRows.length ? <ul className="operation-list case-queue-list">{reportRows.map((row, index) => {
        const item = cases.get(row.number + ":" + row.key);
        const track = new URLSearchParams({ modulo: "seguimiento", buscar: row.number });
        return <li key={[row.key, row.number, row.at, index].join(":")}>
          <div className="operation-identity"><span className="case-guide">{row.number ? "Guía " + row.number : "Guía no informada"}</span><strong>{row.reason || "Novedad de transportadora"}</strong>
            {row.carrier || row.city ? <small>{[row.carrier, row.city].filter(Boolean).join(" · ")}</small> : null}
            {row.at ? <small>Reportada <time>{effiNoveltyDate(row.at, false)}</time></small> : null}
            {row.lastManagement ? <small>Última gestión en Effi <time>{effiNoveltyDate(row.lastManagement)}</time></small> : null}
            {item?.updated ? <small>Última actualización <time dateTime={item.updated}>{consultationTime.format(new Date(item.updated))}</time></small> : null}</div>
          <div className="management-row-status"><strong>{row.stateLabel}</strong><small>{caseOwner(item, profile.id, names)}</small></div>
          <div className="operation-actions">
            {row.number && showCases && !inShift && effiState === "1" ? <QuickNoveltyStatus record={item} row={row} search={personalSearch} page={page} view={view} /> : null}
            {row.number && showTracking ? <Link className="text-link" href={"/?" + track + "#expediente-guia"} prefetch={false}>Ver seguimiento</Link> : null}
            {row.number && showCases ? <Link className="button button-outline" prefetch={false} aria-current={report === row ? "true" : undefined}
              href={location({ novedad: row.key, novedadGuia: row.number }, "detalle-novedad")}>Revisar novedad</Link> : null}
            {inShift ? <ShiftNoticeButton type="novedades" notice={noticeKey(row)} seen={viewed} page={page} /> : null}
          </div>
          {row.details ? <EffiNoveltyInlineFacts item={row.details} /> : null}
        </li>;
      })}</ul> : <p className="empty">{data ? "No hay reportes que coincidan en esta página." : "No se pudo consultar Effi. Intenta de nuevo."}</p>}
      {data && (page > 1 || page < Math.min(data.pages, 1000)) ? <div className="log-links operation-pagination">
        {page > 1 ? <Link className="button button-outline" href={inShift ? shiftNoticeUrl("novedades", viewed, page - 1) + "#effi-consulta" : location({ paginaEffi: String(page - 1) })} prefetch={false}>Anterior</Link> : null}
        {page < Math.min(data.pages, 1000) ? <Link className="button button-outline" href={inShift ? shiftNoticeUrl("novedades", viewed, page + 1) + "#effi-consulta" : location({ paginaEffi: String(page + 1) })} prefetch={false}>Siguiente</Link> : null}
      </div> : null}
    </CardContent>
  </Card>;
  return selected ? <div className="office-workspace has-office-panel">{board}
    <Suspense key={record?.id ?? report?.key ?? "nuevo"} fallback={<p className="muted office-panel-loading" id="detalle-novedad" role="status">Consultando la gestión…</p>}>
      <NoveltyManagementPanel report={report ?? (direct ? { ...direct, reason: "" } : undefined)} record={record} newCase={newCase} page={report?.sourcePage ?? page} view={view} close={location()}
        search={personalSearch} owner={caseOwner(record, profile.id, names)} writable={!record?.assigned || record.assigned === profile.id || profile.role === "administrador"} notice={query.get("aviso")} />
    </Suspense>
  </div> : board;
}

function QuickNoveltyStatus({ record, row, search, page, view }: {
  record?: WorkRecord; row?: { key: string; number: string; sourcePage: number }; search: string; page: number; view: string;
}) {
  return <details className="novelty-quick">
    <summary>Estado interno</summary>
    <form action={updateNoveltyManagement} className="admin-form">
      <ManagementSubmission /><input type="hidden" name="rapido" value="1" />
      <input type="hidden" name="vistaNovedad" value={view} /><input type="hidden" name="buscarCaso" value={search} />
      <input type="hidden" name="paginaEffi" value={row?.sourcePage ?? page} /><input type="hidden" name="paginaLista" value={page} />
      {record ? <input type="hidden" name="novedadCaso" value={record.id} /> : row ? <>
        <input type="hidden" name="novedad" value={row.key} /><input type="hidden" name="novedadGuia" value={row.number} />
      </> : null}
      <label>Estado<select name="state" defaultValue="" required>
        <option value="" disabled>{record?.state ?? "Seleccionar"}</option>
        {workflow.pqrs.filter((state) => state !== record?.state).map((state) => <option key={state}>{state}</option>)}
      </select></label>
      <label>Observación<input name="note" maxLength={1200} placeholder="Requerida al resolver o cerrar" /></label>
      <PendingSubmit label="Guardar estado interno" variant="outline" />
    </form>
  </details>;
}

async function NoveltyManagementPanel({ report, record, newCase, page, view, close, search, owner, writable, notice }: {
  report?: { number: string; key: string; reason: string }; record?: WorkRecord; newCase: boolean; page: number;
  view: string; close: string; search: string; owner: string; writable: boolean; notice: string | null;
}) {
  const events = record ? await logisticsRecords(["event:pqrs"], { recordId: record.id }) : [];
  const original = record?.detail.split(/\r?\n/).filter((line) => !line.startsWith(noveltySourceLabel) && line !== manualNoveltyMarker).join("\n").trim();
  const entries = record && (original || record.attachment) ? [...events, { ...record, detail: original ?? "" }] : events;
  const [latest, ...earlier] = entries.filter(({ detail, attachment }) => detail || attachment);
  const guide = report?.number ?? record?.guide ?? "";
  const sourceKey = report?.key || record?.detail.split(/\r?\n/).find((line) => line.startsWith(noveltySourceLabel))?.slice(noveltySourceLabel.length) || "";
  const fields = <>
    {record && !report ? <input type="hidden" name="novedadCaso" value={record.id} /> : null}
    {report ? <><input type="hidden" name="novedad" value={report.key} /><input type="hidden" name="novedadGuia" value={report.number} /></> : null}
    <input type="hidden" name="paginaEffi" value={page} /><input type="hidden" name="vistaNovedad" value={view} />
    {search ? <input type="hidden" name="buscarCaso" value={search} /> : null}
  </>;
  return <aside className="office-side-panel" id="detalle-novedad" aria-labelledby="novelty-detail-title" tabIndex={-1}>
    <header><div><p>Novedades Effi</p><h2 id="novelty-detail-title">{newCase ? "Registrar nuevo caso" : "Guía " + guide}</h2></div>
      <Link href={close} className="office-panel-close" aria-label="Cerrar detalle" prefetch={false}><X size={20} aria-hidden="true" /></Link></header>
    <div className="office-panel-body">
      {!newCase ? <><p className="management-report-title">{record?.title ?? report?.reason}</p>
        <div className="case-panel-status"><CaseStatus type="pqrs" state={record?.state} /><small>Gestión interna · {owner}</small></div></> : null}
      <ManagementFeedback notice={notice} />
      {!demo && !newCase && sourceKey ? <Suspense fallback={<p className="muted" role="status">Consultando el reporte y sus soluciones en Effi…</p>}>
        <EffiNoveltyDetails noveltyKey={sourceKey} guide={guide} writable={writable} />
      </Suspense> : null}
      {record ? <LatestManagementNote entry={latest} /> : null}
      {!newCase && !record?.assigned ? <form action={updateNoveltyManagement} className="management-take-form">
        {fields}<Button type="submit" name="tomar" value="1">Tomar para mí</Button>
      </form> : null}
      {writable ? <form action={updateNoveltyManagement} className="management-update-form" key={events[0]?.id ?? guide}>
        {fields}
        {newCase ? <><input type="hidden" name="manual" value="1" />
          <label>Motivo<input name="title" maxLength={130} required /></label>
          <label>Número de guía o referencia<input name="novedadGuia" maxLength={100} required /></label></> : null}
        <ManagementUpdateFields type="pqrs" state={record?.state} noteId="novelty-note" />
      </form> : null}
      {earlier.length ? <details className="management-previous"><summary>Ver historial anterior</summary><ManagementHistory entries={earlier} /></details> : null}
      {record ? <Link href={"/?" + new URLSearchParams({ modulo: "pqrs", caso: record.id, vista: "todos" }) + "#caso-" + record.id}
        className="office-panel-link" prefetch={false}>Abrir caso en Movimientos trans</Link> : null}
    </div>
  </aside>;
}
