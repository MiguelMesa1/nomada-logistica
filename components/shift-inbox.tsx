import Link from "next/link";
import { updateShiftItem } from "@/app/logistics-actions";
import { canAccess, isTaskArea, taskAreaLabel, taskAreas, workflow, type LogisticsProfile } from "@/lib/logistics";
import { shiftItems } from "@/lib/logistics-store";
import { isTransientDatabaseError } from "@/lib/database";
import { isNoveltyCase } from "@/lib/novelty-management";
import { addDays, bogotaDate } from "@/lib/format";
import { contactLabel, shiftPriority, type ShiftItem } from "@/lib/shift";
import { EffiOperations } from "./effi-insights";
import { ContactField, ManagementSubmission } from "./management-history";
import { OfficeReports } from "./office-operations";
import { ConnectionNotice } from "./connection-notice";
import { PendingSubmit } from "./pending-submit";
import { ShiftClock } from "./shift-clock";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";

function shiftUrl(view: string, id = "", page = 1, area = "") {
  const query = new URLSearchParams({ modulo: "turno", vistaTurno: view });
  if (id) query.set("item", id);
  if (page > 1) query.set("pagina", String(page));
  if (area) query.set("areaTurno", area);
  return "/?" + query + (id ? "#gestion-turno" : "");
}

function sourceUrl(item: ShiftItem) {
  if (item.type === "tareas") return "/?modulo=tareas&tarea=" + item.id + "#tarea-" + item.id;
  if (item.type === "oficina") return "/?modulo=oficina&vista=gestiones&registro=" + item.id + "#registro-" + item.id;
  if (item.type === "cambios") return "/?modulo=cambios&registro=" + item.id + "#bandeja-cambios";
  if (isNoveltyCase(item)) return "/?modulo=novedades&novedadCaso=" + item.id + "#detalle-novedad";
  return "/?modulo=pqrs&caso=" + item.id + "#caso-" + item.id;
}

function label(item: ShiftItem) {
  return item.type === "tareas" ? "Tarea" : item.type === "oficina" ? "Retiro en oficina"
    : item.type === "cambios" ? "Cambio de producto" : isNoveltyCase(item) ? "Novedad" : taskAreaLabel("PQRS");
}

export async function ShiftInbox({ profile, query }: { profile: LogisticsProfile; query: URLSearchParams }) {
  const today = bogotaDate();
  const now = new Date().toISOString();
  const admin = profile.role === "administrador";
  const requestedArea = query.get("areaTurno") ?? "";
  const area = !admin ? (profile.role === "bodega" ? "Bodega" : "PQRS")
    : isTaskArea(requestedArea) ? requestedArea : "PQRS";
  const views = [
    { key: "pendientes", name: "Atender ahora" }, { key: "programados", name: "Programados" },
    ...(area === "PQRS" && canAccess(profile.role, "novedades") ? [{ key: "novedades", name: "Novedades por tomar" }] : []),
    ...(area === "PQRS" && canAccess(profile.role, "oficina") ? [{ key: "oficina", name: "Retiros por tomar" }] : []),
  ];
  const view = views.find(v => v.key === query.get("vistaTurno"))?.key ?? "pendientes";
  const tabs = <>
    {admin ? <nav className="shift-area-nav shift-departments" aria-label="Áreas del turno">{taskAreas.map((name) =>
      <Link key={name} href={shiftUrl("pendientes", "", 1, name)} prefetch={false} aria-current={name === area ? "page" : undefined}>{taskAreaLabel(name)}</Link>)}</nav> : null}
    {area === "PQRS" ? <div className="shift-department-links"><h3>Gestiones de Movimientos trans</h3><ul>
      {([["pqrs", "Movimientos trans"], ["oficina", "Oficina principal y retiros"], ["novedades", "Novedades"], ["devoluciones", "Devoluciones"],
        ["cambios", "Cambios de producto"], ["alertas", "Alertas de guías"]] as const).map(([module, title]) =>
        <li key={module}><Link className="text-link" href={`/?modulo=${module}`} prefetch={false}>{title}</Link></li>)}
    </ul></div> : area === "Recuperación" ? <div className="shift-department-links"><Link className="text-link" href="/?modulo=destinos" prefetch={false}>Destinos contraentrega</Link></div>
      : <div className="shift-department-links"><Link className="text-link" href="/?modulo=tareas" prefetch={false}>Tablero de tareas de Bodega</Link></div>}
    {area !== "Recuperación" ? <nav className="log-segments" aria-label={"Bandejas de " + taskAreaLabel(area)}>{views.map(v =>
      <Link key={v.key} href={shiftUrl(v.key, "", 1, area)} aria-current={view === v.key ? "page" : undefined} prefetch={false}>{v.name}</Link>)}</nav> : null}
  </>;
  if (area === "Recuperación") return tabs;
  if (view === "novedades" || view === "oficina") {
    const users = [profile];
    return <>{tabs}{view === "oficina" ? <OfficeReports today={today} query={query} profile={profile} users={users} inShift />
      : <EffiOperations kind="novedades" today={today} query={query} profile={profile} users={users} showCases showTracking inShift />}</>;
  }
  const items = await shiftItems(profile).catch((error) => {
    if (!isTransientDatabaseError(error)) throw error;
    return null;
  });
  if (!items) return <>{tabs}<ConnectionNotice /></>;
  const areaOf = (item: ShiftItem) => item.type !== "tareas" ? "PQRS" : isTaskArea(item.review) ? item.review : item.review === "Administración" ? "PQRS" : "Bodega";
  const rank = (i: ShiftItem) => shiftPriority(i, now, today);
  const current = items.filter(i => (rank(i) === 3) === (view === "programados")).sort((a, b) =>
    rank(a) - rank(b) || (a.contact || a.due || "9999").localeCompare(b.contact || b.due || "9999") ||
    a.updated.localeCompare(b.updated) || a.id.localeCompare(b.id));
  const rows = current.filter((item) => areaOf(item) === area);
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(query.get("pagina"))) || 1));
  const visible = rows.slice((page - 1) * 25, page * 25);
  const selected = items.find(i => i.id === query.get("item") && areaOf(i) === area);
  const midnight = Date.parse(addDays(today, 1) + "T00:00:00-05:00");
  const next = items.reduce((soonest, i) => i.contact > now ? Math.min(soonest, Date.parse(i.contact)) : soonest, midnight);
  return <>{tabs}<ShiftClock next={next} />
    <div className={selected ? "shift-layout with-detail" : "shift-layout"}>
      <Card><CardHeader><CardTitle>{view === "programados" ? "Contactos programados" : "Por atender"}{area ? " · " + taskAreaLabel(area) : ""} · {rows.length}</CardTitle></CardHeader>
        <CardContent>{(area === "PQRS" ? [...new Set(visible.map(label))] : [""]).map((name) =>
          <section className="shift-area-section" key={name}>{name ? <h3>{name}</h3> : null}{visible.filter((item) => !name || label(item) === name).map(item => <Link key={item.id} className="shift-row" href={shiftUrl(view, item.id, page, area)} prefetch={false}
          aria-current={selected?.id === item.id ? "true" : undefined}>
          <span><small>{label(item)}{item.number ? " · Guía " + item.number : ""}</small><strong>{item.title}</strong>
            <small>{admin ? (item.assigned ? item.assigneeName || item.assigned : "Sin asignar") + " · " : ""}{item.lastNote || item.state}</small></span>
          <span><b>{item.contact ? (item.contact <= now ? "Retomar contacto" : "Contacto programado")
            : item.due && item.due < today ? "Vencido" : item.priority === "Alta" ? "Prioridad alta" : item.state}</b>
            <small>{item.contact ? contactLabel(item.contact) : item.due || "Actualizado " + contactLabel(item.updated)}</small></span>
        </Link>)}</section>)}
        {!rows.length ? <p className="empty">{view === "programados" ? "Sin contactos programados." : "Estás al día con los pendientes registrados de tu área."}</p> : null}
        {pages > 1 ? <nav className="log-links" aria-label="Páginas del turno">{page > 1 && <Link href={shiftUrl(view, "", page - 1, area)}>Anterior</Link>}
          <span>{page} de {pages}</span>{page < pages && <Link href={shiftUrl(view, "", page + 1, area)}>Siguiente</Link>}</nav> : null}</CardContent></Card>
      {selected ? <Card id="gestion-turno" tabIndex={-1}><CardHeader><div><p className="eyebrow">{label(selected)}</p>
        <CardTitle>{selected.title}</CardTitle></div><Link href={shiftUrl(view, "", page, area)}>Cerrar</Link></CardHeader>
        <CardContent className="shift-detail"><p>{selected.number && "Guía " + selected.number + " · "}{selected.state}</p>
          <p>{selected.lastNote || "Sin observaciones registradas."}<small>{selected.lastAuthor} · {contactLabel(selected.updated)}</small></p>
          {selected.contact && <p>Próximo contacto · {contactLabel(selected.contact)}</p>}
          <form action={updateShiftItem}><ManagementSubmission /><input type="hidden" name="id" value={selected.id} />
            <input type="hidden" name="type" value={selected.type} />
            <input type="hidden" name="areaTurno" value={area} /><input type="hidden" name="vistaTurno" value={view} />
            <label>Estado<select name="state" defaultValue=""><option value="">Mantener · {selected.state}</option>
              {workflow[selected.type].map(state => <option key={state}>{state}</option>)}</select></label>
            <label>Nota de gestión<textarea name="note" rows={3} maxLength={1200} /></label><ContactField />
            {selected.contact ? <label className="check"><input type="checkbox" name="finishContact" value="1" /> Marcar contacto como atendido</label> : null}
            <PendingSubmit label="Guardar gestión" /></form>
          {(selected.type !== "tareas" || selected.assigned || profile.role === "administrador") &&
            <Link className="text-link" href={sourceUrl(selected)}>Ver historial completo</Link>}
        </CardContent></Card> : null}
    </div></>;
}
