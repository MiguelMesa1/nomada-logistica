import Link from "next/link";
import { Suspense } from "react";
import { Inbox, Plus, UserRound, X } from "lucide-react";
import { addOfficeObservation } from "@/app/logistics-actions";
import { LatestManagementNote, ManagementFeedback, ManagementHistory, ManagementUpdateFields } from "@/components/management-history";
import { caseOwner, CaseStatus, ManagementArchiveTools } from "@/components/case-queues";
import { ManagedRecordDelete } from "@/components/managed-record-delete";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { effiOfficeGuide, effiOfficePickups, waitingOfficeGuides } from "@/lib/effi-insights";
import { logisticsData, logisticsFinishedCases, logisticsGuideById, logisticsGuidePage, logisticsOfficeAssignments, logisticsOfficeCases, logisticsOfficeGuides, logisticsRecords } from "@/lib/logistics-store";
import { calendarDays, matchesOfficeDays, officeFilterFields } from "@/lib/delivery-alerts";
import { officeEntryDate } from "@/lib/office-age";
import { carrierName } from "@/lib/carrier-metrics";
import { bogotaDate, number } from "@/lib/format";
import { demo } from "@/lib/store";
import { isOpenManagement, matchesCaseSearch, officeStage, type Guide, type LogisticsProfile } from "@/lib/logistics";
import { workRecordFields } from "@/lib/work-record-fields";
import { seenShiftNotices } from "@/lib/logistics-store";
import { shiftNoticeUrl } from "@/lib/shift";
import { ShiftNoticeButton, ShiftNoticeTabs } from "./shift-notices";

const officeRoute = "/?modulo=oficina";
const activeOfficeRoute = officeRoute + "&vistaOficina=activas";

async function OfficeAge({ guide, today }: { guide: Guide; today: string }) {
  const entry = await officeEntryDate(guide, today).catch(() => null);
  return <OfficeAgeLabel entry={entry} today={today} />;
}

function OfficeAgeLabel({ entry, today }: { entry: string | null; today: string }) {
  if (!entry) return <small>Ingreso en oficina sin confirmar</small>;
  const days = calendarDays(entry,today);
  return <strong>{days === 0 ? "Ingresó hoy" : days + (days === 1 ? " día en oficina" : " días en oficina")} · {entry}</strong>;
}

export async function officeGuideRecipient(reference: string) {
  if (demo) return { name: "Cliente de demostración", phone: "300 000 0000", secondPhone: reference.endsWith("4211") ? "301 000 0000" : "" };
  return (await effiOfficeGuide(reference).catch(() => null))?.recipient;
}

export function OfficeNavigation({ work, register, personal, archive }: { work: boolean; register: boolean; personal: boolean; archive: boolean }) {
  return <div className="office-navigation">
    <nav className="log-segments" aria-label="Vistas de retiros en oficina">
      <Link href={officeRoute} aria-current={!work && !personal && !archive ? "page" : undefined} prefetch={false}><Inbox size={16} aria-hidden="true" />Por tomar</Link>
      <Link href={activeOfficeRoute} className="my-cases-link" aria-current={personal || work ? "page" : undefined} prefetch={false}><UserRound size={16} aria-hidden="true" />Gestiones activas</Link>
      <Link href={officeRoute + "&vistaOficina=finalizadas#mis-casos-oficina"} aria-current={archive ? "page" : undefined} prefetch={false}>Finalizadas</Link>
    </nav>
    {!register ? <Link href={officeRoute + "&vista=gestiones&nuevo=1#registrar-oficina"} className="button button-primary">
      <Plus size={16} aria-hidden="true" />Registrar en oficina</Link> : null}
  </div>;
}

async function MyOfficeCases({ today, query, profile, names }: {
  today: string;
  query: URLSearchParams; profile: LogisticsProfile; names: Map<string, string>;
}) {
  const search = query.get("buscarCaso")?.trim() ?? "";
  const closed = query.get("vistaOficina") === "finalizadas";
  const mine = !closed && query.get("vistaOficina") === "mias";
  const page = Math.min(10000, Math.max(1, Math.trunc(Number(query.get("paginaFinalizados"))) || 1));
  const archive = closed ? await logisticsFinishedCases("oficina", page, search) : null;
  const cases = archive?.rows ?? await logisticsOfficeCases(mine ? profile.id : "");
  const selected = cases.find((record) => isOpenManagement("oficina", record.state) !== closed &&
    (record.id === query.get("gestion") || !query.has("gestion") && record.guide === query.get("retiro")));
  const personalRoute = new URLSearchParams({ modulo: "oficina", vistaOficina: closed ? "finalizadas" : mine ? "mias" : "activas" });
  const context = new URLSearchParams(personalRoute);
  if (search) context.set("buscarCaso", search);
  if (closed && page > 1) context.set("paginaFinalizados", String(page));
  const close = "/?" + context;
  const matching = closed ? cases : cases.filter((record) => matchesCaseSearch(search, record.number, record.guide, record.title));
  const visible = matching.filter((record) => isOpenManagement("oficina", record.state) !== closed);
  const waiting = !closed && visible.length ? await (demo ? logisticsData([], { guides:true }).then((d) => d.guides.filter((g) => g.active && g.state === "9")) :
    waitingOfficeGuides(today)).catch(() => null) : [];
  const waitingByRef = new Map<string, Guide>();
  for (const g of waiting ?? []) { waitingByRef.set(g.id,g); waitingByRef.set(g.number,g); }
  return <div className={"office-workspace" + (selected ? " has-office-panel" : "")}>
    <Card className="operation-panel" id="mis-casos-oficina">
      <CardHeader><div><CardTitle>{closed ? "Retiros finalizados" : "Gestiones activas de oficina"}</CardTitle>
        <CardDescription>{closed ? "Gestiones finalizadas por el equipo." : mine ? "Retiros pendientes asignados a ti." : "Retiros con una gestión abierta en el equipo."}</CardDescription></div>
      </CardHeader>
      <CardContent>
        {!closed ? <nav className="log-segments" aria-label="Responsable de la gestión">
          {[["activas", "Todo el equipo"], ["mias", "Asignadas a mí"]].map(([view, label]) =>
            <Link key={view} href={officeRoute + "&" + new URLSearchParams({ vistaOficina: view, ...(search ? { buscarCaso: search } : {}) }) + "#mis-casos-oficina"}
              prefetch={false} aria-current={(view === "mias") === mine ? "page" : undefined}>{label}</Link>)}
        </nav> : null}
        <ManagementArchiveTools route={personalRoute} anchor="mis-casos-oficina" search={search} page={closed ? page : 1}
          hasMore={archive?.hasMore ?? false} label={closed ? "Buscar retiros finalizados" : "Buscar gestiones activas"} />
        {visible.length ? <ul className="operation-list case-queue-list">{visible.map((record) => {
        const waitingGuide = waitingByRef.get(record.guide) ?? waitingByRef.get(record.number);
        const detail = close + "&" + new URLSearchParams({ gestion: record.id, retiro: record.guide }) + "#detalle-oficina";
        return <li key={record.id} data-selected={selected?.id === record.id}>
          <div className="operation-identity"><span className="case-guide">Guía {record.number}</span><strong>{record.title}</strong>
            {waitingGuide ? <Suspense fallback={<small>Consultando ingreso…</small>}><OfficeAge guide={waitingGuide} today={today}/></Suspense> : waiting === null ? <small>Permanencia sin confirmar</small> : null}</div>
          <div className="management-row-status"><CaseStatus type="oficina" state={record.state} /><small>{caseOwner(record, profile.id, names)}</small></div>
          <Link href={detail} className="button button-outline" prefetch={false} aria-current={selected?.id === record.id ? "true" : undefined}>
            {closed || record.assigned && record.assigned !== profile.id && profile.role !== "administrador" ? "Ver gestión" : "Continuar gestión"}</Link>
        </li>;
      })}</ul> : <p className="empty">{search ? "No hay casos que coincidan con la búsqueda." : closed ? "Aún no hay gestiones finalizadas." : "No tienes casos por gestionar."}</p>}</CardContent>
    </Card>
    {selected ? <Suspense key={selected.id} fallback={<p className="muted office-panel-loading" role="status">Consultando la gestión…</p>}>
      <OfficeGuidePanel reference={selected.guide} selected={selected} personal close={close} search={search} notice={query.get("aviso")} profile={profile} names={names} />
    </Suspense> : null}
  </div>;
}

export async function OfficeReports({ today, query, syncAt, profile, users, inShift = false }: {
  today: string; query: URLSearchParams; syncAt?: string; profile: LogisticsProfile; users: LogisticsProfile[]; inShift?: boolean;
}) {
  const names = new Map(users.map(({ id, name }) => [id, name]));
  if (!inShift && ["activas", "mias", "finalizadas"].includes(query.get("vistaOficina") ?? "")) return <MyOfficeCases today={today} query={query} profile={profile} names={names} />;
  const request = Number(query.get("paginaOficina"));
  const requestedPage = Number.isInteger(request) && request >= 1 && request <= 1000 ? request : 1;
  const filters = new URLSearchParams();
  for (const field of officeFilterFields) {
    const value = inShift ? "" : query.get(field)?.trim();
    if (value) filters.set(field, value);
  }
  const guideSearch = filters.get("guiaOficina") ?? "";
  const citySearch = filters.get("destinoOficina") ?? "";
  const carrierSearch = filters.get("transportadoraOficina") ?? "";
  const minDays = filters.get("diasMinOficina") ?? "";
  const maxDays = filters.get("diasMaxOficina") ?? "";
  const invalidDays = [minDays, maxDays].some((value) => value && !/^\d{1,5}$/.test(value)) ||
    Boolean(minDays && maxDays && Number(minDays) > Number(maxDays));
  const byDays = Boolean(minDays || maxDays);
  const filtered = filters.size > 0;
  const live = demo ? null : await (filtered ? waitingOfficeGuides(today) : effiOfficePickups(today, requestedPage)).catch(() => null);
  const paged = filtered ? null : (Array.isArray(live) ? null : live) ??
    await logisticsGuidePage("guias", today, new URLSearchParams({ estadoGuia: "9", pagina: String(requestedPage) }));
  const matches = paged?.rows ?? (Array.isArray(live) ? live : await logisticsOfficeGuides()).filter((guide) =>
    matchesCaseSearch(guideSearch, guide.number, guide.reference) && matchesCaseSearch(citySearch, guide.city) &&
    matchesCaseSearch(carrierSearch, carrierName(guide)));
  const logs = await logisticsOfficeAssignments(matches.flatMap(({ id, number }) => [id, number].filter(Boolean)));
  const byGuide = new Map<string, typeof logs[number]>();
  for (const record of logs) {
    if (!byGuide.has(record.guide) || !byGuide.get(record.guide)?.assigned && record.assigned) byGuide.set(record.guide, record);
  }
  function officePage(pageNumber: number) {
    const context = new URLSearchParams(filters);
    if (pageNumber > 1) context.set("paginaOficina", String(pageNumber));
    return officeRoute + (context.size ? "&" + context : "");
  }
  const pending = matches.filter(({ id, number }) => [byGuide.get(id), byGuide.get(number)].every((work) => !work || !work.assigned && isOpenManagement("oficina", work.state)))
    .map((guide) => ({ guide, work: byGuide.get(guide.id) ?? byGuide.get(guide.number), notice: guide.id + ":" + (guide.officeSince || guide.shipped) }));
  const entryDates = new Map<string, string | null>();
  let historyUnavailable = 0;
  if (byDays && !invalidDays) {
    for (let start = 0; start < pending.length; start += 8) {
      await Promise.all(pending.slice(start, start + 8).map(async ({ guide }) => {
        const entry = await officeEntryDate(guide, today).catch(() => null);
        if (!entry) historyUnavailable++;
        entryDates.set(guide.id, entry);
      }));
    }
  }
  const matchingAge = !byDays ? pending : invalidDays ? [] : pending.filter(({ guide }) =>
    matchesOfficeDays(entryDates.get(guide.id) ?? null, today, minDays ? Number(minDays) : null, maxDays ? Number(maxDays) : null));
  const pages = paged?.pages ?? Math.max(1, Math.ceil(matchingAge.length / 20));
  const page = paged?.page ?? Math.min(requestedPage, pages);
  const visible = filtered ? matchingAge.slice((page - 1) * 20, page * 20) : matchingAge;
  const listLink = officePage(page);
  const viewed = inShift && query.get("avisos") === "vistos";
  const pageLink = (pageNumber: number) => (inShift ? shiftNoticeUrl("oficina", viewed, pageNumber) : officePage(pageNumber)) + "#reportados-oficina";
  const reference = query.get("retiro") ?? "";
  const known = matches.find((guide) => guide.id === reference || guide.number === reference);
  const seen = inShift ? await seenShiftNotices(profile.id, "oficina", visible.map(({ notice }) => notice)) : new Set<string>();
  const candidates = inShift ? visible.filter(({ notice }) => seen.has(notice) === viewed) : visible;
  const syncTime = syncAt ? new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" }).format(new Date(syncAt)) : "";
  return <div className={"office-workspace" + (reference ? " has-office-panel" : "")}><Card id="reportados-oficina" className="operation-panel">
    <CardHeader><div><CardTitle>Pendientes de retiro en oficina</CardTitle><CardDescription>{live ? "Reportados por Effi" : demo ? "Datos de demostración" : syncTime ? "Último corte sincronizado · " + syncTime : "Consulta de Effi no disponible"}</CardDescription></div>
      <span className="tag operation-total">{number(candidates.length)} {viewed ? "vistos" : "por tomar"} en esta página</span></CardHeader>
    <CardContent>
      {!inShift ? <form key={filters.toString()} action="/#reportados-oficina" className="filters">
        <input type="hidden" name="modulo" value="oficina" />
        <label>Guía o referencia<input name="guiaOficina" defaultValue={guideSearch} maxLength={120} /></label>
        <label>Destino<input name="destinoOficina" defaultValue={citySearch} maxLength={120} /></label>
        <label>Transportadora<input name="transportadoraOficina" defaultValue={carrierSearch} maxLength={120} /></label>
        <label>Mínimo de días en oficina<input type="number" name="diasMinOficina" min={0} max={99999} defaultValue={minDays} /></label>
        <label>Máximo de días en oficina<input type="number" name="diasMaxOficina" min={0} max={99999} defaultValue={maxDays} /></label>
        <Button type="submit" variant="outline">Filtrar</Button>
        {filtered ? <Link className="text-link" href={officeRoute + "#reportados-oficina"}>Limpiar filtros</Link> : null}
      </form> : null}
      {invalidDays ? <p className="warning" role="status">Escribe días enteros a partir de 0 y un máximo igual o mayor al mínimo.</p> : null}
      {historyUnavailable ? <p className="muted operation-note">Sin fecha de ingreso confirmada para {number(historyUnavailable)} {historyUnavailable === 1 ? "guía" : "guías"}.</p> : null}
      {!live && !demo ? <p className="muted operation-note">Effi no respondió. Se muestran las guías disponibles en el último corte.</p> : null}
      {inShift ? <ShiftNoticeTabs type="oficina" seen={viewed} /> : null}
      {candidates.length ? <ul className="operation-list case-queue-list">{candidates.map(({ guide, work, notice }) => {
        const details = listLink + "&retiro=" + encodeURIComponent(guide.id) + "#detalle-oficina";
        return <li key={guide.id} className="office-report" data-selected={known?.id === guide.id}>
          <div className="operation-identity"><span className="case-guide">Guía {guide.number}</span><strong>{work?.title || "Retiro en oficina"}</strong><small>{[guide.city, guide.carrier].filter(Boolean).join(" · ")}</small>
            {byDays ? <OfficeAgeLabel entry={entryDates.get(guide.id) ?? null} today={today} /> : live || demo
              ? <Suspense fallback={<small>Consultando ingreso…</small>}><OfficeAge guide={guide} today={today} /></Suspense> : <small>Ingreso sin confirmar en el corte guardado</small>}
            {guide.shipped ? <small>Envío <time dateTime={guide.shipped}>{guide.shipped.split("-").reverse().join("/")}</time></small> : null}</div>
          <div className="management-row-status"><CaseStatus type="oficina" state={work?.state} /><small>Sin asignar</small></div>
          <div className="operation-actions">
            <Link className="button button-outline" href={details} prefetch={false} aria-current={known?.id === guide.id ? "true" : undefined}>Revisar retiro</Link>
            {inShift ? <ShiftNoticeButton type="oficina" notice={notice} seen={viewed} page={page} /> : null}
          </div>
        </li>;
      })}</ul> : <p className="empty">{viewed ? "No hay retiros marcados como vistos en esta página." : "No hay retiros por tomar en esta página."}</p>}
      {page > 1 || page < pages ? <div className="log-links operation-pagination">
        {page > 1 ? <Link className="button button-outline" href={pageLink(page - 1)} prefetch={false}>Anterior</Link> : null}
        {page < Math.min(pages, 1000) ? <Link className="button button-outline" href={pageLink(page + 1)} prefetch={false}>Siguiente</Link> : null}
      </div> : null}
    </CardContent>
  </Card>
  {reference ? <Suspense key={reference} fallback={<p className="muted office-panel-loading" id="detalle-oficina" role="status">Consultando el detalle de la guía…</p>}>
      <OfficeGuidePanel reference={reference} known={known} page={page} close={listLink} filters={filters} recordId={query.get("gestion") ?? undefined}
      notice={query.get("aviso")} profile={profile} names={names} />
  </Suspense> : null}</div>;
}

async function OfficeGuidePanel({ reference, known, page, selected, personal, close, search, filters, recordId, notice, profile, names }: {
  reference: string; known?: Guide; page?: number; selected?: Awaited<ReturnType<typeof logisticsOfficeCases>>[number]; personal?: boolean;
  close: string; search?: string; filters?: URLSearchParams; recordId?: string; notice: string | null; profile: LogisticsProfile; names: Map<string, string>;
}) {
  const [remote, snapshot, selectedEvents] = await Promise.all([
    demo || selected && !reference.includes(":") ? null : effiOfficeGuide(reference).catch(() => null),
    !known && reference.includes(":") ? logisticsGuideById(reference) : null,
    selected ? logisticsRecords(["event:oficina"], { recordId: selected.id }) : [],
  ]);
  const guide = remote?.guide ?? known ?? snapshot;
  const recipient = remote?.recipient ?? (demo && guide ? await officeGuideRecipient(guide.id) : null);
  const guideRefs = guide ? [...new Set([reference, guide.id, guide.number])] : [reference];
  const records = selected ? [selected, ...selectedEvents] : await logisticsRecords(["oficina", "event:oficina"], { guideRefs, recordId });
  const management = records.find(({ type }) => type === "oficina");
  const notes = records.filter((record) => record.type === "event:oficina" && record.title === management?.id);
  if (management) {
    const detail = management.detail.split(/\r?\n/).filter((line) => !workRecordFields.oficina?.some(({ label }) => line.startsWith(label + ": "))).join("\n").trim();
    if (detail || management.attachment) notes.push({ ...management, detail });
  }
  const [latest, ...earlier] = notes.filter(({ detail, attachment }) => detail || attachment);
  const recordedField = (label: string) => management?.detail.split(/\r?\n/).find((line) => line.startsWith(label + ": "))?.slice(label.length + 2) ?? "";
  const name = recipient?.name || recordedField("Nombre del cliente");
  const phone = recipient?.phone || recordedField("Teléfono");
  const secondPhone = recipient?.secondPhone || recordedField("Celular 2");
  const writable = (!management?.assigned || management.assigned === profile.id || profile.role === "administrador") && Boolean(management || guide?.active && guide.state === "9");
  const fields = <><input type="hidden" name="retiro" value={management?.guide ?? guide?.id} />
    {management ? <input type="hidden" name="gestion" value={management.id} /> : null}
    {personal ? <input type="hidden" name="vistaOficina" value={management && !isOpenManagement("oficina", management.state) ? "finalizadas" : "mias"} /> : null}
    {search ? <input type="hidden" name="buscarCaso" value={search} /> : null}
    {page ? <input type="hidden" name="paginaOficina" value={page} /> : null}
    {filters ? [...filters].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />) : null}</>;
  return <aside className="office-side-panel" id="detalle-oficina" aria-labelledby="office-detail-title" tabIndex={-1}>
    <header><div><p>Retiros en oficina</p><h2 id="office-detail-title">{guide || management ? "Guía " + (guide?.number ?? selected?.number ?? reference) : "Detalle de la guía"}</h2></div>
      <Link href={close + (personal ? "#mis-casos-oficina" : "#reportados-oficina")} className="office-panel-close" aria-label="Cerrar detalle" prefetch={false}><X size={20} /></Link></header>
    {guide || management ? <>
      <dl className="office-contact">
        {guide?.active && guide.state === "9" && (remote || demo) ? <div><dt>Permanencia en oficina</dt><dd><OfficeAge guide={guide} today={bogotaDate()}/></dd></div> : null}
        <div><dt>Etapa actual</dt><dd><CaseStatus type="oficina" state={management?.state} /></dd></div>
        <div><dt>Responsable</dt><dd>{caseOwner(management, profile.id, names)}</dd></div>
        <div><dt>Cliente</dt><dd>{name || "Sin nombre informado"}</dd></div>
        <div><dt>Celular</dt><dd>{phone ? <a href={"tel:" + phone.replace(/[^+\d]/g, "")}>{phone}</a> : "Sin celular informado"}</dd></div>
        {secondPhone ? <div><dt>Celular 2</dt><dd><a href={"tel:" + secondPhone.replace(/[^+\d]/g, "")}>{secondPhone}</a></dd></div> : null}
        {guide?.carrier ? <div><dt>Transportadora</dt><dd>{guide.carrier}</dd></div> : null}
      </dl>
      <div className="office-panel-body">
        <ManagementFeedback notice={notice} />
        {management ? <LatestManagementNote entry={latest} /> : null}
        {writable && !management?.assigned ? <form action={addOfficeObservation} className="management-take-form">{fields}
          <Button type="submit" name="tomar" value="1">Tomar gestión</Button></form> : null}
        {writable ? <form key={notes[0]?.id ?? reference} action={addOfficeObservation} className="management-update-form">
          {fields}<ManagementUpdateFields type="oficina" state={management ? officeStage(management.state) : undefined} noteId="office-note" />
        </form> : null}
        {earlier.length ? <details className="management-previous"><summary>Ver historial anterior</summary><ManagementHistory entries={earlier} /></details> : null}
        {management ? <div className="office-panel-actions">
          <Link className="office-panel-link" href={officeRoute + "&vista=gestiones&registro=" + management.id + "#registro-" + management.id}>Abrir gestión</Link>
          {profile.role === "administrador" ? <ManagedRecordDelete id={management.id} type="oficina" /> : null}
        </div> : guide?.active && guide.state === "9" ? <Link className="office-panel-link" href={"/?" + new URLSearchParams({ modulo: "oficina", vista: "gestiones", nuevo: "1", retiro: guide.id,
          guia: guide.number, envio: guide.shipped }) + "#registrar-oficina"}>Registrar gestión completa</Link> : null}
      </div>
    </> : <p className="office-panel-body">No se encontró una guía para esta referencia.</p>}
  </aside>;
}
