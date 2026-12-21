import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import {
  ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, ChevronDown, Circle, CircleAlert, ClipboardList, Clock3, GripVertical, Inbox, MapPin, Pencil, Play, Plus, UserRound,
  RotateCcw, ScanLine, Search, SlidersHorizontal, Trash2, Truck, XCircle,
} from "lucide-react";
import { createWorkRecord, deleteTask, editTask, registerPendingDispatchReason, registerReturnReason, resyncLogistics, takePqrsCase, updateWorkRecord } from "@/app/logistics-actions";
import { ChangeQueue } from "@/components/change-queue";
import { EvidenceInput } from "@/components/evidence-input";
import { TaskBoardDrag } from "@/components/task-board-drag";
import { LogisticsAccounts } from "@/components/logistics-accounts";
import { ManagedRecordDelete } from "@/components/managed-record-delete";
import { ContactField, ManagementSubmission } from "@/components/management-history";
import { caseOwner, CaseStatus } from "@/components/case-queues";
import { PendingSubmit } from "@/components/pending-submit";
import { WarehouseMap } from "@/components/warehouse-map";
import { GuidePackageDetails } from "@/components/guide-package-details";
import { destinationKey } from "@/lib/destination-coverage";
import { boardGuideDeparture, canManageAssignedCase, guideRemissionNumber, guideStatusDuration, isPendingDispatch, isTaskArea, pendingDispatchReasonLimit, taskAreaLabel, taskAreas, taskCompletedAt, taskCompletionStaysOnBoard } from "@/lib/logistics";
import { guideStatusFilter, guideStatusOptions, type GuideModule, type GuidePage } from "@/lib/guide-page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { canAccess, canManagePackingErrors, changeReasons, guideDispatchDate, guideState, guideStatus, internalDispatchedStatus, isLocalDispatch, isNamedTaskAssignee, isOpenManagement, isTaskOverdue, labels, matchesCaseSearch, returnReasons, returnReasonType, taskAssignees, unclassifiedReturn, workflow, workPriorities, type Guide, type LogisticsData, type LogisticsProfile, type Module, type WorkRecord } from "@/lib/logistics";
import { bogotaDate, number } from "@/lib/format";
import { workRecordFields } from "@/lib/work-record-fields";
import type { WarehouseZone } from "@/lib/warehouse-plan";
import { isNoveltyCase } from "@/lib/novelty-case";
import { alertCaseTitles } from "@/lib/alert-cases";

function moduleLink(module: Module, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ modulo: module });
  for (const [key, value] of Object.entries(extra)) if (value) query.set(key, value);
  return "/?" + query;
}
const dateFormatter = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });
const shortDate = new Intl.DateTimeFormat("es-CO", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const shortBogotaDate = new Intl.DateTimeFormat("es-CO", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Bogota" });
const stamp = (date: string) => dateFormatter.format(new Date(date));
function masterTiming({ master, masterSource }: LogisticsData) {
  if (master?.at) return "Corte " + (master.range === "Ejemplo" ? stamp(master.at) : master.at);
  return masterSource?.at ? "Sincronizado " + stamp(masterSource.at) : "";
}

const calendarDate = (date: string | Date) => {
  const dateOnly = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const parsed = date instanceof Date ? date : new Date(date);
  return Number.isFinite(parsed.valueOf()) ? (dateOnly ? shortDate : shortBogotaDate).format(parsed) : "—";
};
const guideLabel = (guide: Guide) => guide.active ? guide.status || guideStatus[guide.state] || "Sin clasificar" : "Anulada";

const guideBadges = {
  "1": { tone: "muted", Icon: Clock3 },
  "2": { tone: "info", Icon: Truck },
  "3": { tone: "warning", Icon: CircleAlert },
  "4": { tone: "success", Icon: CheckCircle2 },
  "5": { tone: "danger", Icon: RotateCcw },
  "6": { tone: "warning", Icon: CircleAlert },
  "7": { tone: "danger", Icon: XCircle },
  "8": { tone: "info", Icon: Truck },
  "9": { tone: "info", Icon: MapPin },
  [internalDispatchedStatus]: { tone: "success", Icon: Truck },
} as const;

function GuideBadge({ guide, global = false, boardDate, today = boardDate }: { guide: Guide; global?: boolean; boardDate?: string; today?: string }) {
  const state = boardDate && isLocalDispatch(guide.city) ? internalDispatchedStatus : guideState(guide);
  const { tone, Icon } = !guide.active ? { tone: "muted", Icon: XCircle }
    : Object.hasOwn(guideBadges, state) ? guideBadges[state as keyof typeof guideBadges]
      : { tone: "muted", Icon: Clock3 };
  const label = guide.active && state === internalDispatchedStatus ? guideStatusOptions[internalDispatchedStatus]
    : global && guide.active
    ? guideStatus[guide.state] || (guide.state ? guide.status || "Estado sin clasificar" : guideStatusOptions["sin-estado"])
    : guideLabel(guide);
  const duration = today ? guideStatusDuration(guide, today) : null;
  return <span className="guide-state-cell"><span className={`log-badge log-badge-${tone}`}><Icon size={14} aria-hidden="true" />{label}</span>
    {duration ? <small title={duration.minimum ? "Tiempo mínimo desde el primer corte de este estado" : "Días calendario en este estado"}>
      {duration.minimum ? "≥ " : ""}{duration.days} {duration.days === 1 ? "día" : "días"} en estado</small> : null}</span>;
}

function GuideLink({ guide, module, context = {} }: { guide: Guide; module: GuideModule; context?: Record<string, string> }) {
  return <Link className="text-link mono" prefetch={false} href={moduleLink(module, { ...context, guia: guide.id }) + "#expediente-guia"}>{guide.number}</Link>;
}

const isOpenCase = (record: WorkRecord) => isOpenManagement("pqrs", record.state);

async function DailyDispatchCount({ dispatches }: { dispatches: Promise<{ guides: Guide[] } | null> }) {
  const result = await dispatches;
  if (!result) return <><strong>—</strong><small className="muted">Consulta de Effi no disponible</small></>;
  const local = result.guides.filter((guide) => isLocalDispatch(guide.city));
  const soacha = local.filter((guide) => guide.city.trim().toLowerCase().startsWith("soacha")).length;
  return <><strong>{number(result.guides.length)}</strong>
    <small className="muted">Bogotá {local.length - soacha} · Soacha {soacha} · Otros {result.guides.length - local.length}</small></>;
}

export function LogisticsHome({ data, profile, dashboard, dispatches, today }: {
  today: string; data: LogisticsData; profile: LogisticsProfile; dashboard: Pick<GuidePage, "counts" | "rows"> | null;
  dispatches?: Promise<{ guides: Guide[] } | null>;
}) {
  const counts = dashboard?.counts;
  const tasks = data.records.filter((row) => row.type === "tareas" && !["Completada", "Cancelada"].includes(row.state));
  const cases = data.records.filter((row) => row.type === "pqrs" && !isNoveltyCase(row) && isOpenCase(row));
  const canGuides = canAccess(profile.role, "guias");
  const reportedProgress = data.master?.progress.trim().match(/^(\d{1,3}(?:[,.]\d+)?)\s*%$/)?.[1];
  const progress = reportedProgress === undefined ? null : Math.min(100, Number(reportedProgress.replace(",", ".")));
  const actions = [
    { module: "guias", label: "Pendientes de días anteriores", count: data.effi?.at ? counts?.backlog : undefined,
      href: "/?modulo=guias&estado=arrastre#listado-guias", Icon: Truck },
    { module: "tareas", label: "Tareas atrasadas", count: tasks.filter((task) => isTaskOverdue(task, today)).length,
      href: "/?modulo=tareas&filtroTareas=atrasadas#tablero-tareas", Icon: CalendarDays },
    { module: "pqrs", label: "Casos de Movimientos trans por gestionar", count: cases.length,
      href: "/?modulo=pqrs#listado-casos", Icon: ClipboardList },
    { module: "novedades", label: "Mis novedades", href: "/?modulo=novedades&vistaNovedad=mios#effi-consulta", Icon: CircleAlert },
    { module: "oficina", label: "Mis retiros en oficina", href: "/?modulo=oficina&vistaOficina=mias#mis-casos-oficina", Icon: UserRound },
    { module: "destinos", label: "Consultar cobertura", href: "/?modulo=destinos", Icon: MapPin },
  ] as const;
  const visibleActions = actions.filter(({ module }) => canAccess(profile.role, module));
  const priority = (action: typeof visibleActions[number]) =>
    "count" in action ? (action.count ? 0 : 1) : 2;
  visibleActions.sort((a, b) => priority(a) - priority(b));
  return <>
    <div className="home-overview">
      <nav className="home-quick-actions" aria-label="Trabajo del turno">
        {visibleActions.map((action) => <Link href={action.href} key={action.module} prefetch={false}
          className={priority(action) === 0 ? "has-work" : undefined}>
          <action.Icon size={18} aria-hidden="true" /><strong>{action.label}</strong>
          {"count" in action && action.count !== undefined ? <span className="action-count">{number(action.count)}</span> : <ArrowRight size={16} aria-hidden="true" />}
        </Link>)}
      </nav>
      {canGuides ? <div className="metric-grid log-metrics">
        <section className="hero-metric log-dispatch">
          <div className="metric-label">Tasa de despacho <span className="currency">Master Key</span></div>
          <strong>{data.master?.rate || "—"}</strong>
          <div className="log-kpi-caption">{data.master ? <>
            <span className="dispatch-goal">Avance hacia la meta <b>{data.master.progress || "—"}</b></span>
            {progress !== null ? <progress className="dispatch-progress" aria-label="Avance hacia la meta de guías" max={100} value={progress} /> : null}
            <span>{data.master.period} · Meta de {data.master.goal} guías</span>
            <small>{masterTiming(data)}</small>
          </> : <span>Pendiente de sincronización</span>}</div>
        </section>
        {[
          { label: "Guías creadas hoy", value: counts?.created, icon: ScanLine, bucket: "creadas", tone: "info" },
          { label: "Despachadas hoy", value: counts?.shipped, icon: Truck, bucket: "despachadas", tone: "success" },
          { label: "Pendientes de hoy", value: counts?.today, icon: Clock3, bucket: "pendientes", tone: "warning" },
          { label: "Pendientes de días anteriores", value: counts?.backlog, icon: CircleAlert, bucket: "arrastre", tone: "danger" },
        ].map(({ label, value, icon: Icon, bucket, tone }) => <Link className={`card metric log-metric-link log-badge-${tone}`} href={moduleLink("guias", { estado: bucket })} key={bucket}>
          <div className="metric-label">{label}<span className="log-metric-icon"><Icon size={17} aria-hidden="true" /></span></div>
          {bucket === "despachadas" && dispatches ? <Suspense fallback={<small className="muted" role="status">Consultando Effi…</small>}>
            <DailyDispatchCount dispatches={dispatches} />
          </Suspense> : <strong>{value !== undefined && data.effi?.at ? number(value) : "—"}</strong>}
          <span className="text-link">Ver guías <ArrowRight size={13} aria-hidden="true" /></span>
        </Link>)}
      </div> : null}
    </div>
    {data.masterSource?.error && canGuides ? <p className="message">Master Key no respondió. Se conserva la última tasa disponible.</p> : null}
    {canGuides || canAccess(profile.role, "pqrs") || canAccess(profile.role, "tareas") ? <div className="overview-grid home-summaries">
      {canGuides ? <Card>
        <CardHeader><div><CardTitle>Pendientes de días anteriores</CardTitle><CardDescription>Por despachar · Hasta 5 guías</CardDescription></div><Link className="text-link" href={moduleLink("guias", { estado: "arrastre" })}>Ver tablero <ArrowRight size={14} /></Link></CardHeader>
        <CardContent>{dashboard?.rows.map((g) =>
          <div className="log-line" key={g.id}><GuideLink guide={g} module="guias" context={{ estado: "arrastre" }} /><span className="muted">{g.city} · {g.carrier}</span><span className="tag">{calendarDate(g.created)}</span></div>
        )}{counts?.backlog ? null : <p className="empty">{data.effi?.at ? "Sin guías pendientes en el corte." : "Aún no hay una lectura de Effi."}</p>}</CardContent>
      </Card> : null}
      {canAccess(profile.role, "pqrs") ? <WorkSummary title="Movimientos trans por atender" module="pqrs" records={cases} /> : null}
      {canAccess(profile.role, "tareas") ? <WorkSummary title="Tareas de bodega" module="tareas" records={tasks} /> : null}
    </div> : null}
  </>;
}

function WorkSummary({ title, module, records }: { title: string; module: Module; records: WorkRecord[] }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle><Link className="text-link" href={moduleLink(module)}>Ver {module === "pqrs" ? "casos" : "tareas"} <ArrowRight size={14} /></Link></CardHeader>
    <CardContent>{records.slice(0, 5).map((record) => <div className="log-line" key={record.id}>
      {module === "pqrs" ? <Link className="text-link log-summary-case" href={moduleLink(module, { caso: record.id }) + "#caso-" + record.id}>{record.title}</Link> : <Link className="text-link log-summary-case" href={moduleLink("tareas", { tarea: record.id }) + "#tarea-" + record.id}>{record.title}</Link>}
      <span className="tag">{record.state}</span>
    </div>)}
      {records.length ? null : <p className="empty">Sin registros pendientes.</p>}</CardContent></Card>;
}

const guideGroups = [
  { key: "", label: "Todas", count: null, Icon: ClipboardList },
  { key: "creadas", label: "Creadas hoy", count: "created", Icon: ScanLine },
  { key: "despachadas", label: "Despachadas hoy", count: "shipped", Icon: Truck },
  { key: "pendientes", label: "Pendientes de hoy", count: "today", Icon: Clock3 },
  { key: "arrastre", label: "Pendientes de días anteriores", count: "backlog", Icon: CircleAlert },
] as const;

export function TrackingExpedient({ selected, records, effiAt, showPqrs, carrierStatus, today }: {
  selected: Guide; records: WorkRecord[]; effiAt?: string; showPqrs: boolean; carrierStatus?: string; today: string;
}) {
  const openCases = showPqrs ? records.filter((record) => record.type === "pqrs" && isOpenCase(record)).length : null;
  const linked = records.filter(({ type }) => type === "pqrs" || type === "cambios" || type === "oficina");
  return <Card className="prototype-panel tracking-linked">
    <CardHeader><CardTitle>Expediente vinculado</CardTitle></CardHeader>
    <CardContent>
      <dl className="tracking-meta">
        <div><dt>Estado global en Effi</dt><dd><GuideBadge guide={selected} global today={today} /></dd></div>
        <div><dt>Creación de la guía</dt><dd>{stamp(selected.created)}</dd></div>
        <div><dt>Salida registrada</dt><dd>{boardGuideDeparture(selected) ? calendarDate(boardGuideDeparture(selected)) : "Sin salida confirmada"}</dd></div>
        {carrierStatus ? <div><dt>Último estado de la transportadora</dt><dd>{carrierStatus}</dd></div> : null}
        <div><dt>Documento Effi</dt><dd>{selected.reference || "Sin dato"}</dd></div>
        {openCases !== null ? <div><dt>Casos abiertos de Movimientos trans</dt><dd>{number(openCases)}</dd></div> : null}
        {selected.returnNumber ? <div><dt>Guía de devolución</dt><dd>{selected.returnNumber}</dd></div> : null}
      </dl>
      {linked.length ? <ul className="tracking-record-links">{linked.map((record) => {
        if (isNoveltyCase(record)) return <li key={record.id}><Link href={moduleLink("novedades", {
          vistaNovedad: isOpenCase(record) ? "" : "finalizadas", novedadCaso: record.id,
        }) + "#detalle-novedad"} prefetch={false}>{record.title}</Link><small>{record.state}</small></li>;
        const module = record.type as "pqrs" | "cambios" | "oficina";
        const anchor = module === "pqrs" ? "#caso-" : module === "cambios" ? "#cambio-" : "#registro-";
        return <li key={record.id}><Link href={moduleLink(module, { [module === "pqrs" ? "caso" : "registro"]: record.id }) + anchor + record.id} prefetch={false}>
          <span className="tag">{labels[module]}</span><strong>{record.title}</strong><ArrowRight size={15} aria-hidden="true" />
        </Link></li>;
      })}</ul> : null}
      {effiAt ? <p className="muted">Último corte de guías · {stamp(effiAt)}</p> : null}
    </CardContent>
  </Card>;
}

function ReturnReasonEditor({ guide, reason, query, inline = false }: { guide: Guide; reason?: string; query: URLSearchParams; inline?: boolean }) {
  const editor = <form action={registerReturnReason} className={inline ? "return-reason-inline-form" : "admin-form return-reason-form"}
    id={inline ? undefined : "motivo-guia"} tabIndex={inline ? undefined : -1}>
    <input type="hidden" name="guia" value={guide.id} />
    <input type="hidden" name="periodo" value={query.get("periodo") ?? ""} />
    <input type="hidden" name="motivo" value={query.get("motivo") ?? ""} />
    <label>Motivo de devolución<select name="reason" defaultValue={reason || unclassifiedReturn}>
      <option value={unclassifiedReturn}>Sin clasificar</option>
      {returnReasons.map((item) => <option key={item}>{item}</option>)}
    </select></label>
    <Button type="submit" variant={inline ? "default" : "outline"}>Guardar motivo</Button>
  </form>;
  return inline ? <details className="return-reason-editor" key={reason}>
    <summary className={"return-reason-link " + (reason ? "assigned" : "")} aria-label={(reason ? "Editar motivo " + reason : "Asignar motivo") + " de la guía " + guide.number}>
      <Pencil size={13} aria-hidden="true" />{reason || "Asignar motivo"}<ChevronDown size={13} aria-hidden="true" className="log-chevron" />
    </summary>{editor}
  </details> : editor;
}

function PendingDispatchReason({ guide, record, context, detail = false, editable = true }: {
  guide: Guide; record?: WorkRecord; context: Record<string, string>; detail?: boolean; editable?: boolean;
}) {
  return <section className="pending-dispatch-reason" aria-label={"Motivo del pendiente de la guía " + guide.number}>
    <strong className="pending-dispatch-label">Motivo del pendiente</strong>
    {record ? <><p className="pending-dispatch-text">{record.detail}</p>
      <small className="muted">{record.author} · {stamp(record.updated)}</small></> :
      <p className="pending-dispatch-missing">Sin motivo registrado</p>}
    {editable ? <details key={record?.updated} className="pending-dispatch-editor">
      <summary aria-label={(record ? "Editar motivo" : "Registrar motivo") + " de la guía " + guide.number}><Pencil size={14} aria-hidden="true" />{record ? "Editar motivo" : "Registrar motivo"}</summary>
      <form action={registerPendingDispatchReason}>
        <input type="hidden" name="guia" value={guide.id} />
        {detail ? <input type="hidden" name="detail" value="1" /> : null}
        {Object.entries(context).map(([name, value]) => value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
        <label>¿Por qué sigue pendiente?<textarea name="reason" rows={3} maxLength={pendingDispatchReasonLimit} required defaultValue={record?.detail}
          placeholder="Ej. Falta un producto, pendiente de confirmación del cliente…" /></label>
        <PendingSubmit label="Guardar motivo" />
      </form>
    </details> : null}
  </section>;
}

export function GuideView({ module, data, page, query, classifications, showTracking, trackingResult, dispatchAt, today }: {
  module: GuideModule; data: LogisticsData; page: GuidePage; query: URLSearchParams;
  classifications: WorkRecord[]; showTracking?: boolean; trackingResult?: ReactNode; dispatchAt?: string | null; today: string;
}) {
  const { counts, available, total, rows, page: currentPage, pages, cities, carriers, selected } = page;
  const filter = query.get("estado") ?? "";
  const city = query.get("ciudad") ?? "";
  const carrier = query.get("transportadora") ?? "";
  const created = query.get("fecha") ?? "";
  const exclude = query.has("excluir");
  const filters = Object.fromEntries([...query].filter(([key, value]) =>
    value && ["buscar", "fecha", "transportadora", "ciudad", "excluir", "periodo", "motivo"].includes(key)));
  const selectedStatus = module === "guias" ? guideStatusFilter(query.get("estadoGuia")) : "";
  if (selectedStatus) filters.estadoGuia = selectedStatus;
  const noveltyView: Record<string, string> = module === "novedades" ? { vistaNovedad: "guias" } : {};
  const context = { ...filters, ...noveltyView, estado: filter, pagina: query.get("pagina") ?? "" };
  const tracking = module === "seguimiento";
  const returns = module === "devoluciones";
  const reasonsByGuide = new Map(classifications.map((record) => [record.guide, record]));
  const reasonLink = (guide: Guide) => <ReturnReasonEditor guide={guide} reason={reasonsByGuide.get(guide.id)?.state} query={query} inline />;
  const useGlobalStatus = tracking || module === "guias";
  const boardDate = module === "guias" ? today : undefined;
  const dispatched = module === "guias" && filter === "despachadas";
  const pendingReason = (guide: Guide, detail = false) => {
    if (module !== "guias") return null;
    const editable = !dispatched && isPendingDispatch(guide);
    const record = reasonsByGuide.get(guide.id);
    return editable || detail && record ? <PendingDispatchReason guide={guide} record={record} context={context} detail={detail} editable={editable} /> : null;
  };
  const showGuideDates = Boolean(boardDate || tracking);
  const departure = (guide: Guide) => dispatched ? guideDispatchDate(guide) : showGuideDates ? boardGuideDeparture(guide) : guide.shipped;
  const creation = (guide: Guide) => showGuideDates ? stamp(guide.created) : calendarDate(guide.created);
  const filtersCount = Object.keys(filters).length - Number(tracking && Boolean(filters.buscar));
  const clear = moduleLink(module, { ...noveltyView, estado: filter, ...(tracking ? { buscar: filters.buscar ?? "", guia: query.get("guia") ?? "" } : {}) });
  return <>
    {tracking ? <><form action="/" className="tracking-search" aria-label="Buscar guía">
      <input type="hidden" name="modulo" value="seguimiento" />
      <label><Search size={20} aria-hidden="true" /><span className="sr-only">Buscar guía, teléfono o nombre del cliente</span>
        <input name="buscar" type="search" list="tracking-references" key={filters.buscar ?? selected?.id}
          defaultValue={filters.buscar ?? selected?.number} maxLength={120} placeholder="Guía, teléfono o nombre del cliente" required />
      </label>
      <datalist id="tracking-references">{rows.slice(0, 12).map((guide) => <option key={guide.id} value={guide.number}>{guide.city} · {guide.carrier}</option>)}</datalist>
      <Button type="submit">Buscar</Button>
      {filters.buscar || query.get("guia") ? <Link className="button tracking-clear" href={moduleLink("seguimiento", Object.fromEntries(Object.entries(filters).filter(([key]) => key !== "buscar")))} prefetch={false}>Quitar filtro</Link> : null}
    </form>
    {page.matches.length > 1 && !selected ? <Card className="tracking-candidates"><CardHeader><CardTitle>Guías encontradas</CardTitle>
      <CardDescription>Selecciona una guía para ver su seguimiento.</CardDescription></CardHeader>
      <CardContent>{page.matches.map((guide) => <div className="log-line" key={guide.id}>
        <GuideLink guide={guide} module={module} context={context} /><span>{guide.recipient?.name || guide.city}</span>
        <small>{calendarDate(guide.created)} · {guide.carrier}</small>
      </div>)}</CardContent></Card> : null}
    {!selected && currentPage === 1 && rows.length ? <nav className="tracking-recent" aria-label="Guías recientes">
      {rows.slice(0, 4).map((guide) => <GuideLink key={guide.id} guide={guide} module={module} context={context} />)}
    </nav> : null}</> : null}
    {data.effi?.error ? <p className="message">La última lectura de Effi falló. Se conserva el corte válido anterior.</p> : null}
    {tracking ? trackingResult : null}
    <div className="log-guide-tools">
      {module === "guias" && query.get("consulta") !== "despachos" ? <Link className="button button-outline effi-query-button"
        href={moduleLink(module, { ...context, consulta: "despachos" }) + "#effi-consulta"} prefetch={false}>Ver relaciones de despacho</Link> : null}
      {module === "guias" ? <nav className="guide-buckets" aria-label="Grupos de guías">
        {guideGroups.map(({ key, label, count, Icon }) => <Link key={key} data-bucket={key} href={moduleLink(module, { ...filters, estado: key })}
          aria-current={filter === key ? "page" : undefined}><Icon size={18} aria-hidden="true" /><strong>{label}</strong>
          {key === "despachadas" && dispatchAt === null ? <span>—</span>
            : data.effi?.at || key === "despachadas" && dispatchAt ? <span>{number(count ? counts[count] : available)}</span> : null}</Link>)}
      </nav> : null}
      <details className="log-filter-panel" key={JSON.stringify(filters)}>
        <summary><SlidersHorizontal size={16} aria-hidden="true" /> Filtros {filtersCount ? <span className="tag">{filtersCount} {filtersCount === 1 ? "activo" : "activos"}</span> : null}<ChevronDown size={15} aria-hidden="true" className="log-chevron" /></summary>
        <form className="filters log-filters" action="/">
          <input type="hidden" name="modulo" value={module} />
          {module === "novedades" ? <input type="hidden" name="vistaNovedad" value="guias" /> : null}
          {filters.periodo ? <input type="hidden" name="periodo" value={filters.periodo} /> : null}
          {filters.motivo ? <input type="hidden" name="motivo" value={filters.motivo} /> : null}
          {filter ? <input type="hidden" name="estado" value={filter} /> : null}
          {tracking ? <>
            {filters.buscar ? <input type="hidden" name="buscar" value={filters.buscar} /> : null}
            {query.get("guia") ? <input type="hidden" name="guia" value={query.get("guia") ?? ""} /> : null}
          </> : <label>Guía o remisión<input name="buscar" maxLength={120} defaultValue={filters.buscar ?? ""} /></label>}
          <label>Fecha de creación<input type="date" name="fecha" defaultValue={created} /></label>
          <label>Transportadora<select name="transportadora" defaultValue={carrier}><option value="">Todas</option>{carriers.map((option) => <option key={option}>{option}</option>)}</select></label>
          {module === "guias" ? <label>Estado de la guía<select name="estadoGuia" defaultValue={selectedStatus}>
            <option value="">Todos</option>
            {Object.entries(guideStatusOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label> : null}
          <label>Ciudad<select name="ciudad" defaultValue={city}><option value="">Todas</option>{cities.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label className="check"><input type="checkbox" name="excluir" defaultChecked={exclude} /> Excluir Bogotá y Soacha</label>
          <Button type="submit" variant="outline">Aplicar filtros</Button>
          {filtersCount ? <Link className="reset" href={clear}>Limpiar filtros</Link> : null}
        </form>
      </details>
    </div>
    {!tracking && selected ? <Card className="log-guide-detail" id="expediente-guia" tabIndex={-1}>
      <CardHeader><div><CardTitle>Expediente {selected.number}</CardTitle><CardDescription>{selected.carrier || "Transportadora sin identificar"} · {selected.city || "Destino sin identificar"}</CardDescription></div><GuideBadge guide={selected} global={useGlobalStatus} boardDate={boardDate} /></CardHeader>
      <CardContent>
        {pendingReason(selected, true)}
        <Suspense key={selected.id} fallback={<p className="muted" role="status">Consultando datos del paquete…</p>}>
          <GuidePackageDetails guide={selected} />
        </Suspense>
        <dl className="guide-meta">{[
          [boardDate ? "Creación de la guía" : "Creación", stamp(selected.created)],
          [boardDate ? "Salida registrada" : "Salida", departure(selected) ? calendarDate(departure(selected)) : boardDate ? "Sin salida confirmada" : ""],
          ["Fecha de estado final", selected.final && calendarDate(selected.final)],
          ["Relación de despacho", selected.relation], ["Documento de referencia", selected.reference], ["Guía de devolución", selected.returnNumber],
        ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value || "Sin dato"}</dd></div>)}</dl>
        {data.records.filter((record) => record.type !== returnReasonType && (record.guide === selected.id || record.guide === selected.number)).map((record) =>
          <div className="log-line" key={record.id}><strong>{record.type.startsWith("event:") ? "Actuación interna" : labels[record.type as Module]}</strong><span>{record.detail || record.title}</span><span className="muted">{stamp(record.at)}</span></div>
        )}
        {(module === "guias" || module === "devoluciones") && showTracking ? <Link className="text-link" prefetch={false}
          href={moduleLink("seguimiento", { guia: selected.id }) + "#expediente-guia"}>Ver seguimiento de transportadora</Link> : null}
        {returns && selected.active && selected.state === "5" ? <ReturnReasonEditor guide={selected} query={query}
          reason={data.records.find((record) => record.type === returnReasonType && record.guide === selected.id)?.state} /> : null}
        <Link className="text-link log-back-link" href={moduleLink(module, context) + "#listado-guias"}><ArrowLeft size={14} aria-hidden="true" />Volver al listado</Link>
      </CardContent>
    </Card> : null}
    <Card id="listado-guias" className="log-guide-list" tabIndex={-1}>
      <CardHeader><div><CardTitle>{tracking ? (filtersCount ? "Listado de guías" : "Todas las guías") : module === "guias" ? guideGroups.find((group) => group.key === filter && group.key !== "")?.label ?? "Listado de guías" : labels[module]}</CardTitle><CardDescription>{dispatched && dispatchAt ? "Consulta de despachos en Effi · " + stamp(dispatchAt) : data.effi?.at ? "Último corte Effi · " + stamp(data.effi.at) : "Sin carga de Effi"}{!tracking && filters.buscar ? " · Búsqueda: " + filters.buscar : ""}</CardDescription></div>{!dispatched || dispatchAt !== null ? <span className="tag">{number(total)} {total === 1 ? "guía" : "guías"}</span> : null}</CardHeader>
      {rows.length ? <><div className="table-scroll log-guide-table" role="region" aria-label="Listado de guías" tabIndex={0}><table>
        <thead><tr><th>Guía</th>{module === "guias" ? <th>Número de remisión</th> : null}<th>{showGuideDates ? "Creación de la guía" : "Creación"}</th><th>Destino</th><th>Transportadora</th><th>{useGlobalStatus ? "Estado global Effi" : "Estado"}</th><th>{dispatched ? "Despacho" : showGuideDates ? "Salida registrada" : "Salida"}</th>{returns ? <th>Motivo</th> : null}</tr></thead>
        <tbody>{rows.map((guide) => <tr key={guide.id}><td><GuideLink guide={guide} module={module} context={context} /></td>{module === "guias" ? <td className="mono">{guideRemissionNumber(guide) || "—"}</td> : null}<td>{creation(guide)}</td>
          <td>{guide.city || "—"}</td><td>{guide.carrier || "—"}</td><td><GuideBadge guide={guide} global={useGlobalStatus} boardDate={boardDate} today={showGuideDates ? today : undefined} />{pendingReason(guide)}</td><td>{departure(guide) ? calendarDate(departure(guide)) : showGuideDates ? <small className="muted">Sin salida confirmada</small> : "—"}</td>{returns ? <td>{reasonLink(guide)}</td> : null}</tr>)}</tbody>
      </table></div>
      <ul className="log-guide-cards" aria-label="Listado de guías">
        {rows.map((guide) => <li key={guide.id}>
          <div><GuideLink guide={guide} module={module} context={context} /><GuideBadge guide={guide} global={useGlobalStatus} boardDate={boardDate} today={showGuideDates ? today : undefined} /></div>
          {module === "guias" ? <small>Remisión <strong className="mono">{guideRemissionNumber(guide) || "—"}</strong></small> : null}
          <p>{guide.city || "Destino sin identificar"} · {guide.carrier || "Transportadora sin identificar"}</p>
          <small>Creación {creation(guide)}{departure(guide) ? (dispatched ? " · Despacho " : " · Salida ") + calendarDate(departure(guide)) : showGuideDates ? " · Sin salida confirmada" : ""}</small>
          {pendingReason(guide)}
          {returns ? reasonLink(guide) : null}
        </li>)}
      </ul></> : <div className="log-empty">
        <Search size={21} aria-hidden="true" />
        <p>{dispatched && dispatchAt === null ? "No se pudo consultar el conteo de despachos en Effi." : data.effi?.at || dispatched && dispatchAt ? "No hay guías en esta vista." : "Aún no hay guías sincronizadas."}</p>
        {filtersCount ? <Link className="text-link" href={clear}>Limpiar filtros</Link> : null}
      </div>}
      {pages > 1 ? <CardContent className="log-links">
        {currentPage > 1 ? <Link className="button button-outline" href={moduleLink(module, { ...context, guia: tracking ? selected?.id ?? "" : "", pagina: String(currentPage - 1) }) + "#listado-guias"}>Anterior</Link> : null}
        <span>Página {currentPage} de {pages}</span>
        {currentPage < pages ? <Link className="button button-outline" href={moduleLink(module, { ...context, guia: tracking ? selected?.id ?? "" : "", pagina: String(currentPage + 1) }) + "#listado-guias"}>Siguiente</Link> : null}
      </CardContent> : null}
    </Card>
  </>;
}

type RecordModule = keyof typeof workflow;
const newLabel: Record<Exclude<RecordModule, "errores">, string> = {
  tareas: "Nueva tarea", pqrs: "Nuevo caso", oficina: "Registrar gestión", cambios: "Registrar cambio",
};

const taskStages = [
  { state: "Pendiente", label: "Pendiente", Icon: Circle, tone: "pending" },
  { state: "En proceso", label: "En proceso", Icon: Play, tone: "progress" },
  { state: "Bloqueada", label: "Bloqueada", Icon: CircleAlert, tone: "blocked" },
  { state: "Completada", label: "Completadas", Icon: CheckCircle2, tone: "complete" },
  { state: "Cancelada", label: "Cancelada", Icon: XCircle, tone: "cancelled" },
] as const;

function WorkScheduleFields({ record, defaultDue }: { record?: WorkRecord; defaultDue?: string }) {
  return <>
    <label>Vence el<input name="due" type="date" defaultValue={record?.due ?? defaultDue} /></label>
    <label>Prioridad<select name="priority" defaultValue={record?.priority ?? "Media"}>
      {record ? <option value="">Sin prioridad</option> : null}
      {workPriorities.map((priority) => <option key={priority}>{priority}</option>)}
    </select></label>
  </>;
}

function TaskAssigneeField({ users, record, warehouseOnly = false }: { users: LogisticsProfile[]; record?: WorkRecord; warehouseOnly?: boolean }) {
  const legacy = record?.assigned && !isNamedTaskAssignee(record.assigned) ? record.assigned : "";
  return <>{warehouseOnly ? null : <label>Área<select name="area" defaultValue={record?.review === "Administración" ? "PQRS" : record && isTaskArea(record.review) ? record.review : "Bodega"}>
    {taskAreas.map((area) => <option key={area} value={area}>{taskAreaLabel(area)}</option>)}
  </select></label>}<label>Responsable de tarea<select name="assigned" defaultValue={record?.assigned ?? ""} required={!record || Boolean(record.assigned)}>
    <option value="">Seleccionar</option>
    {legacy ? <option value={legacy}>{users.find((user) => user.id === legacy)?.name ?? "Responsable anterior"} (asignación actual)</option> : null}
    {taskAssignees.map((name) => <option key={name} value={name}>{name}</option>)}
  </select></label></>;
}

function TaskManagement({ record, users, admin, editing, confirming }: {
  record: WorkRecord; users: LogisticsProfile[]; admin: boolean; editing: boolean; confirming: boolean;
}) {
  const anchor = "#tarea-" + record.id;
  const list = moduleLink("tareas", { tarea: record.id }) + anchor;
  return <div className="task-management">
    {editing ? <form className="admin-form task-edit-panel" action={editTask} aria-label="Editar tarea">
      <input type="hidden" name="id" value={record.id} />
      <label>Título<input name="title" maxLength={130} defaultValue={record.title} required /></label>
      <WorkScheduleFields record={record} />
      {admin ? <TaskAssigneeField users={users} record={record} /> : null}
      <label className="log-form-detail">Detalle<textarea name="detail" maxLength={2400} rows={3} defaultValue={record.detail} /></label>
      <EvidenceInput replace={record.attachment} />
      <div className="task-actions">
        <Button type="submit">Guardar cambios</Button><Link className="button button-outline" href={list} prefetch={false}>Cancelar</Link>
      </div>
    </form> : confirming ? <form className="task-delete-panel" action={deleteTask} aria-label="Confirmar eliminación">
      <input type="hidden" name="id" value={record.id} />
      <input type="hidden" name="etapa" value={record.state} />
      <strong>¿Eliminar esta tarea?</strong>
      <p>Se eliminará su historial de estados{record.attachment ? " y la evidencia adjunta" : ""}.</p>
      <div className="task-actions">
        <Link className="button button-outline" href={list} prefetch={false}>Cancelar</Link>
        <Button type="submit" variant="outline" className="task-delete-button" name="confirm" value="yes">Eliminar tarea</Button>
      </div>
  </form> : <div className="task-actions task-card-actions">
      <Link className="button button-ghost button-icon" href={moduleLink("tareas", { editar: record.id }) + anchor} prefetch={false} aria-label="Editar" title="Editar tarea">
        <Pencil size={16} aria-hidden="true" />
      </Link>
      <Link className="button button-ghost button-icon task-delete-button" href={moduleLink("tareas", { eliminar: record.id }) + anchor} prefetch={false} aria-label="Eliminar" title="Eliminar tarea">
        <Trash2 size={16} aria-hidden="true" />
      </Link>
    </div>}
  </div>;
}

function TaskBoard({ records, eventsByRecord, users, profile, query, today }: {
  records: WorkRecord[]; eventsByRecord: Map<string, WorkRecord[]>; users: LogisticsProfile[];
  profile: LogisticsProfile; query: URLSearchParams; today: string;
}) {
  const names = new Map(users.map(({ id, name }) => [id, name]));
  const overdue = new Set(records.filter((record) => isTaskOverdue(record, today)).map(({ id }) => id));
  const focused = query.get("editar") || query.get("eliminar") || query.get("tarea");
  const filter = query.get("filtroTareas");
  const cancelled = records.filter(({ state }) => state === "Cancelada");
  const completedTasks = records.filter(({ state }) => state === "Completada");
  const completedDates = new Map(completedTasks.map((task) =>
    [task.id, bogotaDate(new Date(taskCompletedAt(task, eventsByRecord.get(task.id) ?? [])))]));
  const olderCompleted = completedTasks.filter(({ id, due }) => !taskCompletionStaysOnBoard(due, completedDates.get(id) ?? "", today))
    .sort((a, b) => (completedDates.get(b.id) ?? "").localeCompare(completedDates.get(a.id) ?? "") || b.updated.localeCompare(a.updated));
  const olderIds = new Set(olderCompleted.map(({ id }) => id));
  const cancelledView = cancelled.some(({ id }) => id === focused) || filter === "canceladas";
  const completedView = !cancelledView && (olderIds.has(focused ?? "") || filter === "completadas" || query.has("historialTareas"));
  const archive = cancelledView || completedView;
  const onlyOverdue = !archive && filter === "atrasadas" && !focused;
  const pageSize = 16;
  const pages = Math.max(1, Math.ceil(olderCompleted.length / pageSize));
  const historicalFocus = olderCompleted.findIndex(({ id }) => id === focused);
  const requestedPage = Math.floor(Number(query.get("paginaHistorial")) || 1);
  const page = historicalFocus >= 0 ? Math.floor(historicalFocus / pageSize) + 1 : Math.max(1, Math.min(requestedPage, pages));
  const completedLink = (n: number) => moduleLink("tareas", { filtroTareas: "completadas", paginaHistorial: n > 1 ? String(n) : "" }) + "#tablero-tareas";
  const backlog = { state: "", label: "Atrasadas", Icon: CircleAlert, tone: "overdue" };
  const openBoardStages = taskStages.filter(({ state }) => state !== "Cancelada");
  const columns = archive ? taskStages.filter(({ state }) => state === (completedView ? "Completada" : "Cancelada")) : [...openBoardStages, backlog];
  const tasks = completedView ? olderCompleted.slice((page - 1) * pageSize, page * pageSize) : cancelledView ? cancelled :
    records.filter(({ state, id }) => state === "Completada" ? !olderIds.has(id) : onlyOverdue ? overdue.has(id) : state !== "Cancelada");
  const columnFor = (record: WorkRecord) => overdue.has(record.id) ? "overdue" : taskStages.find(({ state }) => state === record.state)?.tone ?? "pending";
  const unassigned = "Sin responsable";
  const ownerFor = (record: WorkRecord) => record.assigned || unassigned;
  const ownerName = (owner: string) => isNamedTaskAssignee(owner) || owner === unassigned ? owner : names.get(owner)
    ?? (owner === profile.id || owner === "demo-bodega" ? "Cuenta de Bodega" : "Responsable anterior");
  const owners = [...new Set([...(archive ? [] : taskAssignees), ...tasks.map(ownerFor)])];
  const todaysTasks = records.filter(({ due, state }) => due === today && state !== "Cancelada");
  const completed = todaysTasks.filter(({ state }) => state === "Completada").length;
  const active = taskStages.find(({ state }) => state === query.get("etapa")) ?? taskStages[0];
  return <Card className="task-board task-person-board" id="tablero-tareas">
    <CardHeader className="task-board-header"><div className="task-board-title">
      <span className="task-board-emblem"><ClipboardList size={23} aria-hidden="true" /></span>
      <div><CardTitle>{completedView ? "Tareas completadas" : cancelledView ? "Tareas canceladas" : "Tareas del día"}</CardTitle>
        <CardDescription>{completedView ? "Consulta cuándo se terminó cada tarea y su historial." :
          cancelledView ? "Consulta el detalle de las tareas canceladas." : "Arrastra o toca el control de una tarea para moverla. Las completadas quedan en el tablero durante el día en que se terminan o hasta que venza su plazo."}</CardDescription></div>
    </div>
      <div className="task-day-progress"><span>Hoy</span><progress value={completed} max={todaysTasks.length || 1}
        aria-label="Tareas completadas de hoy" /><strong>{completed} de {todaysTasks.length} completadas</strong></div>
      <Link className="button button-primary task-create" href={moduleLink("tareas", { nuevo: "1", etapa: active.state }) + "#nueva-tarea"} prefetch={false} aria-label="Nueva tarea" title="Nueva tarea">
        <Plus size={18} aria-hidden="true" /><span>Nueva tarea</span>
      </Link>
    </CardHeader>
    <CardContent>
      <TaskBoardDrag destinations={openBoardStages.map(({ state, label, tone }) => ({ state, label, tone }))}>
      <nav className="log-segments task-filters" aria-label="Vistas de tareas">
        <Link prefetch={false} href={moduleLink("tareas") + "#tablero-tareas"} aria-current={!onlyOverdue && !archive ? "page" : undefined}>Tablero <span>{records.length - cancelled.length - completedTasks.length}</span></Link>
        <Link prefetch={false} className="task-overdue-filter" href={moduleLink("tareas", { filtroTareas: "atrasadas" }) + "#tablero-tareas"}
          aria-current={onlyOverdue ? "page" : undefined}><CircleAlert size={16} aria-hidden="true" />Atrasadas <span>{overdue.size}</span></Link>
        <Link prefetch={false} href={completedLink(1)} aria-current={completedView ? "page" : undefined}>
          <CheckCircle2 size={16} aria-hidden="true" />Completadas <span>{olderCompleted.length}</span></Link>
        {cancelled.length ? <Link prefetch={false} href={moduleLink("tareas", { filtroTareas: "canceladas" }) + "#tablero-tareas"}
          aria-current={cancelledView ? "page" : undefined}>Canceladas <span>{cancelled.length}</span></Link> : null}
      </nav>
      {owners.length ? <div className="task-person-scroll" role="region" aria-label="Tablero por responsable" tabIndex={0}>
        <div className="task-person-grid" data-compact={columns.length === 1 || undefined}>
        <div className="task-person-header"><span>Responsable</span></div>
        {columns.map(({ label, Icon, tone }) => <div className={`task-person-header task-stage-${tone}`} key={tone}>
          <Icon size={15} aria-hidden="true" /><span>{label}</span><strong>{tasks.filter((record) => columnFor(record) === tone).length}</strong>
        </div>)}
        {owners.map((owner) => {
          const own = tasks.filter((record) => ownerFor(record) === owner);
          const load = records.filter((record) => ownerFor(record) === owner && !["Completada", "Cancelada"].includes(record.state)).length;
          const name = ownerName(owner);
          return <section className="task-person-lane" key={owner} aria-label={name}>
            <header className="task-person-owner"><strong>{name}</strong>{archive ? null : <small>Carga activa <b>{load} {load === 1 ? "tarea" : "tareas"}</b></small>}</header>
            {columns.map((column) => {
              const matching = own.filter((record) => columnFor(record) === column.tone);
              const cellTasks = completedView ? matching : matching.sort((a, b) => cancelledView || column.state === "Completada"
                ? b.updated.localeCompare(a.updated) : (a.due || "9999").localeCompare(b.due || "9999"));
              const targetOwner = isNamedTaskAssignee(owner) ? owner : undefined;
              const completionSlot = !archive && column.state === "Completada";
              const renderTask = (record: WorkRecord) => {
                const assignee = isNamedTaskAssignee(record.assigned) ? record.assigned : names.get(record.assigned)
                  ?? (profile.id === record.assigned ? profile.name : record.assigned ? "Responsable anterior" : "");
                const events = eventsByRecord.get(record.id) ?? [];
                const completedOn = completedDates.get(record.id);
                return <article className="task-entry" data-task-card data-task-state={record.state} data-task-assignee={record.assigned}
                  data-priority={record.priority} data-overdue={overdue.has(record.id) || undefined} id={"tarea-" + record.id} tabIndex={-1} key={record.id}>
                  <div className="task-card-heading">
                    <h4><button type="button" data-task-handle className="task-drag-handle" aria-pressed="false" aria-label={"Mover tarea: " + record.title}>
                      <GripVertical size={16} aria-hidden="true" /><span>{record.title}</span>
                    </button></h4>
                    {record.priority ? <span className="task-priority" data-priority={record.priority}>{record.priority}</span> : null}</div>
                  {assignee || completedOn || record.due || isTaskArea(record.review) ? <div className="task-card-meta muted">
                    {overdue.has(record.id) ? <span className="log-badge log-badge-danger"><CircleAlert size={14} aria-hidden="true" />En atraso</span> : null}
                    {overdue.has(record.id) ? <span>{record.state}</span> : null}
                    {isTaskArea(record.review) ? <span className="task-area-label">{taskAreaLabel(record.review)}</span> : null}
                    {completedOn ? <span className="task-completed-date"><CheckCircle2 size={14} aria-hidden="true" /><time dateTime={completedOn}>Completada el {calendarDate(completedOn)}</time></span> : null}
                    {record.due ? <span><CalendarDays size={14} aria-hidden="true" /><time dateTime={record.due}>{completedView ? "Vencía" : "Vence"} {calendarDate(record.due)}</time></span> : null}
                  </div> : null}
                  <details className="task-card-detail" data-task-no-drag open={focused === record.id && (query.get("aviso") === "tarea-nota" || query.has("editar") || query.has("eliminar")) || undefined}>
                    <summary>Detalle e historial <ChevronDown size={14} aria-hidden="true" /></summary>
                    <div className="record-body">
                      <p className="record-detail">{record.detail || "Sin detalle"}</p>
                      {record.attachment ? <a className="text-link" href={"/api/logistica/evidencia?id=" + record.id}>Descargar evidencia</a> : null}
                      {events.length ? <ol className="record-events">{events.map((event) => <li key={event.id}>{stamp(event.at)} · {event.author} · {event.detail}</li>)}</ol> : null}
                      <form className="task-note-form" action={updateWorkRecord}>
                        <input type="hidden" name="type" value="tareas" /><input type="hidden" name="id" value={record.id} />
                        <label>Nota de gestión<input name="note" maxLength={1200} required /></label>
                        <ManagementSubmission />
                        <PendingSubmit label="Guardar nota" variant="outline" />
                      </form>
                    </div>
                  <form action={updateWorkRecord} className="task-stage-form">
                    <input type="hidden" name="type" value="tareas" /><input type="hidden" name="id" value={record.id} />
                    <select name="state" aria-label={"Estado de " + record.title} defaultValue={record.state}>
                      {taskStages.map(({ state, label }) => <option value={state} key={state}>{label}</option>)}
                    </select>
                    <PendingSubmit label="Mover" variant="outline" />
                  </form>
                  <TaskManagement record={record} users={users} admin={profile.role === "administrador"}
                    editing={query.get("editar") === record.id} confirming={query.get("eliminar") === record.id} />
                  </details>
                </article>;
              };
              return <section key={column.tone} className={`task-person-cell task-stage-${column.tone}`} aria-label={name + " · " + column.label}
                data-task-drop={column.state || undefined} data-task-owner={targetOwner}
                data-task-empty={!cellTasks.length || undefined} data-completion-slot={completionSlot || undefined}>
                <div className="task-mobile-stage"><column.Icon size={15} aria-hidden="true" /><strong>{column.label}</strong><span>{cellTasks.length}</span></div>
                {column.state && targetOwner ? <button type="button" className="task-person-drop" data-task-choose
                  aria-label={`Mover a ${name} · ${column.label}`}>Mover aquí</button> : null}
                {cellTasks.map(renderTask)}
                {!cellTasks.length ? <p className="task-person-empty">{completionSlot ? "Suelta aquí para completar" : "Sin tareas"}</p> : null}
              </section>;
            })}
          </section>;
        })}
        </div>
      </div> : <p className="empty">{completedView ? "Aún no hay tareas en el historial de completadas." : "Todavía no hay tareas canceladas."}</p>}
      {completedView && pages > 1 ? <nav className="task-completed-pages" aria-label="Páginas de completadas">
        {page > 1 ? <Link href={completedLink(page - 1)} prefetch={false}>Anterior</Link> : null}
        <span>Página {page} de {pages}</span>
        {page < pages ? <Link href={completedLink(page + 1)} prefetch={false}>Siguiente</Link> : null}
      </nav> : null}
      </TaskBoardDrag>
    </CardContent>
  </Card>;
}

const recordPrompts: Partial<Record<RecordModule, {
  title: string; titleExample: string; detail: string; detailExample: string; noteExample: string;
}>> = {
  pqrs: {
    title: "Motivo del caso", titleExample: "Producto recibido de otra referencia",
    detail: "Solicitud y observaciones", detailExample: "El cliente recibió una referencia distinta y solicita el cambio.",
    noteExample: "Se contactó al cliente y se confirmó la referencia solicitada.",
  },
  oficina: {
    title: "Nombre del cliente", titleExample: "Nombre y apellido",
    detail: "Gestión inicial", detailExample: "Se envía mensaje de oficina. Se llama al cliente y no responde.",
    noteExample: "El cliente confirma que recogerá el pedido el viernes.",
  },
  cambios: {
    title: "Producto original", titleExample: "Guardabarros delantero NS FI",
    detail: "Detalle del cambio", detailExample: "El cliente necesita la referencia para NS carburada.",
    noteExample: "Se entregó la referencia solicitada y se confirmó el pago del excedente.",
  },
};

const caseViews = [
  { key: "", label: "Por gestionar" },
  { key: "mios", label: "Mis pendientes" },
  { key: "cerrados", label: "Finalizados" },
  { key: "todos", label: "Todos" },
] as const;

export function WorkView({ module, data, users, profile, query, recipient, today }: {
  module: RecordModule; data: LogisticsData; users: LogisticsProfile[]; profile: LogisticsProfile; query: URLSearchParams;
  today: string;
  recipient?: { name: string; phone: string; secondPhone: string };
}) {
  const records = data.records.filter((row) => row.type === module &&
    (module !== "oficina" || isOpenManagement("oficina", row.state) || row.id === query.get("registro")) &&
    (module !== "pqrs" || !isNoveltyCase(row)));
  const writable = module !== "errores" || canManagePackingErrors(profile.role);
  const pqrs = module === "pqrs";
  const changes = module === "cambios";
  const prompts = recordPrompts[module];
  const extraFields = workRecordFields[module];
  const newCase = pqrs && query.get("nuevo") === "1";
  const newChange = changes && query.get("nuevo") === "1";
  const newTask = module === "tareas" && query.get("nuevo") === "1";
  const office = module === "oficina";
  const newOffice = office && query.get("nuevo") === "1";
  const presetGuide = newOffice || newCase ? query.get("guia") ?? "" : "";
  const alert = query.get("alerta");
  const alertTitle = newCase && alert === "vencidas" ? alertCaseTitles.vencidas : "";
  const presetTitle = newOffice && presetGuide ? "Retiro en oficina" : alertTitle;
  const officeFields: Record<string, string> = newOffice && presetGuide
    ? { shipped: query.get("envio") ?? "", shipmentStatus: "Disponible para retiro en oficina",
      customer: recipient?.name ?? "", phone: recipient?.phone ?? "", secondPhone: recipient?.secondPhone ?? "" } : {};
  const caseView = caseViews.find(({ key }) => key === query.get("vista"))?.key ?? "";
  const caseSearch = pqrs ? query.get("buscar")?.trim() ?? "" : "";
  const caseContext = { vista: caseView, buscar: caseSearch };
  const selectedCase = pqrs ? query.get("caso") : null;
  const guideNumbers = new Map(data.guides.map((guide) => [guide.id, guide.number]));
  const names = new Map(users.map(({ id, name }) => [id, name]));
  const matchingCases = caseSearch
    ? records.filter((record) => matchesCaseSearch(caseSearch, record.title, record.id, record.guide, guideNumbers.get(record.guide) ?? ""))
    : records;
  const openCases = pqrs ? matchingCases.filter(isOpenCase) : [];
  const caseGroups = { "": openCases, mios: openCases.filter(({ assigned }) => assigned === profile.id),
    cerrados: pqrs ? matchingCases.filter((record) => !isOpenCase(record)) : [], todos: matchingCases };
  const selectedPqrs = selectedCase ? records.find(({ id }) => id === selectedCase) : undefined;
  const visibleRecords = pqrs ? caseGroups[caseView].filter(({ id }) => id !== selectedCase)
    .sort((a, b) => Number(isOpenCase(b)) - Number(isOpenCase(a)) ||
      Number(isOpenCase(b) && Boolean(b.due && b.due < today)) - Number(isOpenCase(a) && Boolean(a.due && a.due < today)) ||
      Number(b.priority === "Alta") - Number(a.priority === "Alta")) : records;
  if (selectedPqrs) visibleRecords.unshift(selectedPqrs);
  const eventsByRecord = new Map<string, WorkRecord[]>();
  for (const event of data.records) {
    if (event.type !== "event:" + module) continue;
    const events = eventsByRecord.get(event.title);
    if (events) events.push(event);
    else eventsByRecord.set(event.title, [event]);
  }
  const recordGuide = module !== "tareas" ? <label>{module === "cambios" || pqrs ? "Guía o referencia" : "Guía"}
    <input name="guide" list="log-guide-ids" maxLength={100} required={office || Boolean(alertTitle)} readOnly={Boolean(alertTitle)}
      defaultValue={presetGuide} placeholder={prompts ? "Ej. 240000000001" : undefined} />
  </label> : null;
  const registration = module !== "errores" && (!pqrs || newCase) && (!changes || newChange) && (!office || newOffice) && (module !== "tareas" || newTask) ?
    <Card id={newTask ? "nueva-tarea" : newCase ? "nuevo-caso" : newChange ? "registrar-cambio" : newOffice ? "registrar-oficina" : undefined}
      className={newOffice ? "office-side-panel office-registration-panel" : newTask || newCase ? "log-new-case" : undefined} tabIndex={newTask || newCase || newOffice ? -1 : undefined}>
      <CardHeader><div><CardTitle>{newLabel[module]}</CardTitle>{alertTitle ? <CardDescription>Caso vinculado a una alerta de guía</CardDescription> : null}</div>
        {newOffice ? <Link className="text-link" href={moduleLink("oficina", { vista: "gestiones" })}>Cancelar</Link> : null}
        {newTask ? <Link className="text-link" href={moduleLink("tareas", { etapa: query.get("etapa") ?? "" }) + "#tablero-tareas"}>Cancelar</Link> : null}
        {newCase ? <Link className="text-link" href={alertTitle && alert ? moduleLink("alertas", { bandeja: alert }) : moduleLink("pqrs", caseContext) + "#listado-casos"}>Cancelar</Link> : null}</CardHeader>
      <CardContent><form action={createWorkRecord} className={newOffice ? "management-update-form" : "admin-form"}>
        <input type="hidden" name="type" value={module} />
        {newOffice && query.get("retiro") ? <input type="hidden" name="retiro" value={query.get("retiro") ?? ""} /> : null}
        {alertTitle ? <input type="hidden" name="alerta" value={alert ?? ""} /> : null}
        <label>{prompts?.title ?? "Título"}<input name="title" maxLength={130} defaultValue={presetTitle} placeholder={prompts?.titleExample} readOnly={Boolean(alertTitle)} required /></label>
        {recordGuide}
        {module === "tareas" || module === "pqrs" ? <WorkScheduleFields defaultDue={newTask ? today : undefined} /> : null}
        {module === "tareas" ? <TaskAssigneeField users={users} warehouseOnly={profile.role === "bodega"} /> : null}
        {module === "cambios" ? <>
          <label>Motivo del cambio<select name="reason">{changeReasons.map((reason) => <option key={reason}>{reason}</option>)}</select></label>
          <label>Revisión<select name="review"><option>Pendiente</option><option>Recibido</option></select></label>
          <label>Estado del cambio<select name="state">{workflow.cambios.map((state) => <option key={state}>{state}</option>)}</select></label>
        </> : null}
        {module === "pqrs" ? <label>Tipo<select name="review"><option>Petición</option><option>Queja</option><option>Reclamo</option><option>Solicitud</option></select></label> : null}
        {newOffice ? <label>Estado de la gestión<select name="state">{workflow.oficina.map((state) => <option key={state}>{state}</option>)}</select></label> : null}
        {extraFields?.filter(({ linked }) => !linked).map(({ name, label, type, maxLength, placeholder }) => <label key={name}>{label}
          <input name={name} type={type ?? "text"} maxLength={type === "date" ? undefined : maxLength} placeholder={placeholder}
            defaultValue={officeFields[name]} />
        </label>)}
        <label className="log-form-detail">{prompts?.detail ?? "Detalle"}
          <textarea name="detail" maxLength={extraFields ? 1200 : 2400} rows={2} placeholder={prompts?.detailExample} />
        </label>
        <EvidenceInput />
        <Button type="submit">{newTask ? "Crear tarea" : pqrs ? "Guardar caso" : "Guardar registro"}</Button>
        {recordGuide ? <datalist id="log-guide-ids">{data.guides.slice(0, 100).map((guide) => <option key={guide.id} value={guide.number} />)}</datalist> : null}
      </form></CardContent>
    </Card> : null;
  const board = module === "tareas" ? <TaskBoard records={records} eventsByRecord={eventsByRecord} users={users} profile={profile} query={query} today={today} />
      : changes ? <ChangeQueue records={data.records} guides={data.guides} query={query} /> : <Card className={pqrs ? "log-case-list" : undefined} id={pqrs ? "listado-casos" : undefined} tabIndex={pqrs ? -1 : undefined}>
      <CardHeader className={pqrs ? "log-case-heading" : undefined}><div><CardTitle>{pqrs ? "Bandeja de casos" : office ? "Gestiones de oficina" : labels[module]}</CardTitle>
        <CardDescription>{visibleRecords.length} {pqrs ? (visibleRecords.length === 1 ? "caso" : "casos") : "registros"}</CardDescription></div>
        {pqrs && !newCase ? <Link className="button button-primary" href={moduleLink("pqrs", { ...caseContext, nuevo: "1" }) + "#nuevo-caso"}><Plus size={16} aria-hidden="true" />Nuevo caso</Link> : null}
      </CardHeader>
      {pqrs ? <div className="log-case-tools">
        <nav className="log-segments" aria-label="Vistas de Movimientos trans">
          {caseViews.map(({ key, label }) => <Link key={key} href={moduleLink("pqrs", { ...caseContext, vista: key }) + "#listado-casos"} prefetch={false}
            className={key === "mios" ? "my-cases-link" : undefined} aria-current={caseView === key ? "page" : undefined}>{label}<span>{caseGroups[key].length}</span></Link>)}
        </nav>
        <form className="search log-case-search" action="/" key={caseSearch}>
          <input type="hidden" name="modulo" value="pqrs" />
          <input type="hidden" name="vista" value={caseView} />
          <input type="search" name="buscar" maxLength={120} defaultValue={caseSearch} enterKeyHint="search" aria-label="Buscar caso en Movimientos trans" placeholder="Buscar por motivo, guía o radicado" />
          <button aria-label="Buscar caso" type="submit"><Search size={16} /></button>
        </form>
      </div> : null}
      {selectedCase && !records.some(({ id }) => id === selectedCase) ? <p className="empty" role="status">El caso solicitado ya no está disponible.</p> : null}
      {visibleRecords.length ? <div className="record-list">{visibleRecords.map((record) => {
        const events = eventsByRecord.get(record.id) ?? [];
        const caseRecord = pqrs || office;
        const open = caseRecord && isOpenManagement(office ? "oficina" : "pqrs", record.state);
        const overdue = pqrs && open && record.due && record.due < today;
        const guide = guideNumbers.get(record.guide) ?? record.guide;
        return <details className="record" key={record.id} id={pqrs ? "caso-" + record.id : "registro-" + record.id}
          open={record.id === selectedCase || record.id === query.get("registro") || undefined}>
          <summary className={caseRecord ? "case-record-summary" : undefined}>
            <div className="log-record-title">
              {caseRecord && guide ? <small className="case-guide">Guía {guide}</small> : null}<strong>{record.title}</strong>
              {pqrs && (record.due || record.priority === "Alta") ? <small>
                {record.due ? <time className={overdue ? "case-overdue" : undefined} dateTime={record.due}>{overdue ? "En atraso desde " : "Vence "}{calendarDate(record.due)}</time> : null}
                {record.priority === "Alta" ? <span className="log-priority">{record.due ? " · " : ""}Prioridad alta</span> : null}
              </small> : null}
            </div>
            {caseRecord ? <div className="management-row-status"><CaseStatus type={office ? "oficina" : "pqrs"} state={record.state} />
              <small>{caseOwner(record, profile.id, names)}</small></div> : <span className="tag">{record.state}</span>}
            {caseRecord ? <span className="case-row-action">{open && canManageAssignedCase(profile, record) ? "Gestionar caso" : "Ver caso"}</span> : null}
            <ChevronDown size={16} aria-hidden="true" className="log-chevron" />
          </summary>
          <div className="record-body">
            <p className="record-detail">{record.detail || "Sin detalle"}</p>
            <p className="muted">{record.author} · {stamp(record.at)}{record.review ? " · " + record.review : ""}{record.due ? " · Vence " + record.due : ""}
              {record.guide ? " · Guía " + (guideNumbers.get(record.guide) ?? record.guide) : ""}{pqrs ? " · Radicado " + record.id : ""}</p>
            {module === "errores" && canAccess(profile.role, "cambios") ? <Link className="text-link" href={moduleLink("cambios")}>Ir a Cambios de producto</Link> : null}
            {office && record.guide ? <Link className="text-link" href={moduleLink("oficina", { retiro: record.guide, gestion: record.id,
              ...(record.assigned === profile.id ? { vistaOficina: "mias", estadoCaso: open ? "" : "finalizados" } : {}) }) + "#detalle-oficina"} prefetch={false}>Abrir gestión de la guía</Link> : null}
            {record.attachment && writable ? <a className="text-link" href={"/api/logistica/evidencia?id=" + record.id}>Descargar evidencia</a> : null}
            {events.length ? <ol className="record-events">{events.map((event) => <li key={event.id}>{stamp(event.at)} · {event.author}{event.detail ? " · " + event.detail : ""}
              {event.attachment && writable ? <> · <a className="text-link" href={"/api/logistica/evidencia?id=" + event.id}>Descargar evidencia</a></> : null}</li>)}</ol> : null}
            {pqrs && open && !record.assigned ? <form action={takePqrsCase} className="case-take">
              <input type="hidden" name="id" value={record.id} />
              <input type="hidden" name="vista" value={caseView} /><input type="hidden" name="buscar" value={caseSearch} />
              <PendingSubmit label="Tomar para mí" />
            </form> : null}
            {writable && !office && canManageAssignedCase(profile, record) ? <form className="admin-form" action={updateWorkRecord}>
              <input type="hidden" name="type" value={module} /><input type="hidden" name="id" value={record.id} />
              {pqrs ? <><input type="hidden" name="vista" value={caseView} /><input type="hidden" name="buscar" value={caseSearch} /></> : null}
              <label>Estado<select name="state" defaultValue={record.state}>{workflow[module].map((state) =>
                <option key={state} value={state}>{state}</option>)}</select></label>
              <label>Nota de gestión<input name="note" maxLength={1200} placeholder={prompts?.noteExample} /></label>
              {pqrs ? <ContactField /> : null}
              <ManagementSubmission />
              <PendingSubmit label="Actualizar" variant="outline" />
            </form> : null}
            {profile.role === "administrador" && (module === "pqrs" || module === "oficina") ? <ManagedRecordDelete id={record.id} type={module} /> : null}
          </div>
        </details>;
      })}</div> : pqrs ? <div className="log-empty">
        <Inbox size={22} aria-hidden="true" />
        <p>{caseSearch ? "No hay casos que coincidan con la búsqueda." : caseView === "" ? "No hay casos por gestionar." : caseView === "mios" ? "No tienes casos pendientes asignados." : caseView === "cerrados" ? "No hay casos finalizados." : "Aún no hay casos registrados."}</p>
        {caseSearch ? <Link className="text-link" href={moduleLink("pqrs", { vista: caseView })}>Limpiar búsqueda</Link> : null}
      </div> : <p className="empty">{module === "errores" ? "Aún no hay cambios con motivo «Error de bodega»." : "Aún no hay registros."}</p>}
    </Card>;
  return newOffice ? <div className="office-workspace has-office-panel">{board}{registration}</div> : <>{registration}{board}</>;
}

export function MapView({ records, plan, editable, selectedZone }: { records: WorkRecord[]; plan: readonly WarehouseZone[]; editable: boolean; selectedZone: string }) {
  const zones = [...new Set(records.map((record) => record.review))];
  return <>
    <WarehouseMap key={selectedZone} zones={plan} editable={editable} initialZone={selectedZone} />
    {zones.map((zone) => <Card key={zone}><CardHeader><CardTitle>{zone || "Posiciones"}</CardTitle></CardHeader><CardContent className="stock-grid">
      {records.filter((item) => item.review === zone).map((item) => <details className="map-position" key={item.id}><summary><MapPin size={16} /> {item.title} <span className="tag">{item.state}</span></summary><div className="record-body">
        <p className="muted">{item.detail}</p>
        {editable ? <form action={updateWorkRecord} className="admin-form"><input type="hidden" name="type" value="mapa" /><input type="hidden" name="id" value={item.id} />
          <label>Estado<select name="state" defaultValue={item.state}><option>Disponible</option><option>Ocupada</option><option>Operativa</option><option>Revisar</option></select></label>
          <Button type="submit" variant="outline">Actualizar</Button></form> : null}
      </div></details>)}
    </CardContent></Card>)}
    {editable ? <Card><CardHeader><CardTitle>Agregar posición</CardTitle></CardHeader><CardContent><form action={createWorkRecord} className="admin-form">
      <input type="hidden" name="type" value="mapa" />
      <label>Código<input name="title" maxLength={130} required /></label><label>Zona<input name="review" maxLength={120} required /></label>
      <label>Descripción<input name="detail" maxLength={2400} /></label><Button type="submit">Guardar posición</Button>
    </form></CardContent></Card> : null}
  </>;
}

export function DestinationsView({ records, search, editable, carriers }: { records: WorkRecord[]; search: string; editable: boolean; carriers: string[] }) {
  const query = search.toLocaleLowerCase("es-CO");
  const carrierKeys = carriers.map(destinationKey);
  const rows = records.filter((record) => {
    const key = destinationKey(record.detail);
    if ((key === "coordinadora" || key.startsWith("coordinadora ")) && record.state !== "Con recaudo") return false;
    return carrierKeys.some((carrier) => key === carrier || key.startsWith(carrier + " ")) &&
      [record.title, record.detail, record.state].some((item) => item.toLocaleLowerCase("es-CO").includes(query));
  });
  return <>
    {rows.length ? <Card><CardHeader><div><CardTitle>Cobertura registrada manualmente</CardTitle><CardDescription>Consulta la fecha de cada corte antes de ofrecer contraentrega.</CardDescription></div></CardHeader>
      <div className="table-scroll" role="region" aria-label="Cobertura registrada manualmente" tabIndex={0}><table>
        <thead><tr><th>Ruta</th><th>Transportadora</th><th>Recaudo</th><th>Fecha de corte</th><th>Fuente</th></tr></thead>
        <tbody>{rows.map((record) => <tr key={record.id}><td>{record.title}</td><td>{record.detail}</td><td>{record.state}</td><td>{record.due}</td><td>{record.review}</td></tr>)}</tbody>
      </table></div>
    </Card> : null}
    {editable && carriers.length ? <Card><CardHeader><CardTitle>Registrar cobertura</CardTitle></CardHeader><CardContent><form action={createWorkRecord} className="admin-form">
      <input type="hidden" name="type" value="destinos" />
      <label>Ruta<input name="title" maxLength={130} placeholder="Origen → destino" required /></label>
      <label>Transportadora<select name="detail" defaultValue="" required><option value="" disabled>Seleccionar</option>
        {carriers.map((carrier) => <option key={carrier}>{carrier}</option>)}</select></label><label>Corte<input type="date" name="due" required /></label>
      <label>Recaudo<select name="state"><option>Con recaudo</option><option>Sin recaudo</option><option>Por confirmar</option></select></label>
      <label>Fuente<input name="review" maxLength={120} required /></label><Button type="submit">Guardar cobertura</Button>
    </form></CardContent></Card> : null}
  </>;
}

export function AdminView({ users, actorId, data, audit, demo }: {
  users: LogisticsProfile[]; actorId: string; data: LogisticsData; audit: { actor: string; action: string; target: string; at: string }[]; demo: boolean;
}) {
  return <>
    <LogisticsAccounts users={users} actorId={actorId} demo={demo} />
    <Card><CardHeader><CardTitle>Integraciones</CardTitle></CardHeader><CardContent>
      {[{ name: "Effi", id: "effi", data: data.effi }, { name: "Master Key", id: "master", data: data.masterSource }].map((source) =>
        <div className="log-line" key={source.id}><strong>{source.name}</strong><span className="muted">{source.data?.at ? stamp(source.data.at) : "Sin carga válida"}</span>
          <span className={source.data?.error ? "tag danger" : "tag"}>{source.data?.error ? "Última carga fallida" : source.data?.at ? "Consultable" : "Pendiente"}</span>
          {demo ? null : <form action={resyncLogistics}><input type="hidden" name="source" value={source.id} /><Button type="submit" variant="outline">Sincronizar</Button></form>}
        </div>
      )}
      {data.master ? <p className="muted">Master Key · {data.master.period} · {masterTiming(data)} · {data.master.range}</p> : null}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Auditoría</CardTitle></CardHeader><CardContent>{audit.map((event, index) => <div className="log-line" key={index}>
      <strong>{event.action === "Eliminó caso PQRS" ? "Eliminó caso de Movimientos trans" : event.action}</strong><span>{event.actor}</span><span className="muted">{stamp(event.at)}</span>
    </div>)}{audit.length ? null : <p className="empty">Aún no hay operaciones registradas.</p>}</CardContent></Card>
  </>;
}
