import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity, ArrowLeft, Bell, CalendarDays, ChevronDown, Database, Download, Filter,
  Hash, LayoutDashboard, List, LogOut, MapPin, RefreshCw, Search, ShieldCheck, TriangleAlert,
} from "lucide-react";
import { logout, manualSync, updateProfile } from "@/app/actions";
import { Brand } from "@/components/brand";
import { MetricsTable, Overview, periodLabel } from "@/components/analytics";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { currentProfile } from "@/lib/auth";
import { money, number, readFilters, roleNames, type Filters, type Metric, type Profile, type Run } from "@/lib/sales";
import { audit, can, demo, report, users, validStatuses } from "@/lib/store";

const views = {
  inicio: { label: "Inicio", title: "Resumen de ventas", description: "Rendimiento comercial de tus publicaciones y destinos.", icon: LayoutDashboard },
  posts: { label: "Post ID", title: "Rendimiento por Post ID", description: "Consulta pedidos, valor comercial y tendencias por publicación.", icon: Hash },
  ubicaciones: { label: "Ubicaciones", title: "Destinos de venta", description: "Ciudad y departamento de entrega reportados en el pedido.", icon: MapPin },
  calidad: { label: "Calidad de datos", title: "Calidad de datos", description: "Incidencias de origen y bitácora de sincronización.", icon: TriangleAlert },
  catalogo: { label: "Catálogo", title: "Catálogo de Post ID", description: "Publicaciones, campañas y productos registrados en el catálogo.", icon: List },
  administracion: { label: "Administración", title: "Administración de accesos", description: "Gestiona perfiles habilitados y consulta la auditoría del portal.", icon: ShieldCheck },
};
type View = keyof typeof views;
type Params = Record<string, string | string[] | undefined>;
type Report = Awaited<ReturnType<typeof report>>;
type ReportLink = (changes: Record<string, string>, endpoint?: string) => string;

const notices: Record<string, string> = {
  ok: "Sincronización completada.", busy: "Ya hay una sincronización en curso.",
  failed: "La sincronización falló. Se conserva la última carga válida.",
  denied: "Esta operación requiere permisos adicionales.", invalid: "Revisa los datos del perfil y su rol.",
  saved: "Perfil actualizado.",
};

function timestamp(value?: string | Date) {
  return value ? new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota",
  }).format(new Date(value)) : "Sin carga exitosa";
}

function sorted<T extends Metric>(rows: T[], key: string, descending: boolean) {
  const metric = key === "revenue" || key === "ticket" ? key : "orders";
  return [...rows].sort((a, b) => (b[metric] - a[metric]) * (descending ? 1 : -1) || a.id.localeCompare(b.id, "es"));
}

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const [profile, params] = await Promise.all([currentProfile(), searchParams]);
  if (!profile) redirect("/login");
  const get = (key: string) => typeof params[key] === "string" ? params[key] : "";
  const requested = get("view");
  const view: View = Object.hasOwn(views, requested) ? requested as View : "inicio";
  const qualityAccess = profile.role === "principal" || profile.role === "analista";
  if ((view === "administracion" && profile.role !== "principal") || (view === "calidad" && !qualityAccess)) redirect("/ventas?notice=denied");
  const filters = readFilters(params);
  const [data, members, events] = await Promise.all([
    report(filters, profile), view === "administracion" ? users() : [], view === "administracion" ? audit() : [],
  ]);
  const { summary, latest } = data;
  const nav: ReportLink = (changes, endpoint = "/ventas") => {
    const query = new URLSearchParams();
    const values = { ...filters, view, location: get("location"), sort: get("sort"), direction: get("direction"), detail: get("detail"), ...changes };
    Object.entries(values).forEach(([key, value]) => { if (value) query.set(key, value); });
    return endpoint + "?" + query.toString();
  };
  const navTo = (target: View) => nav({ view: target, detail: "", sort: "", direction: "" });
  const tabs = (Object.keys(views) as View[]).filter((item) => item === "administracion" ? profile.role === "principal" : item === "calidad" ? qualityAccess : true);
  const renderNav = (items: View[]) => items.map((item) => {
    const { icon: Icon, label } = views[item];
    return <Link className="nav-link" key={item} href={navTo(item)} aria-current={view === item ? "page" : undefined}><Icon size={18} /><span>{label}</span></Link>;
  });
  const location = get("location") === "region" ? "region" : "city";
  const sort = (key: string) => nav({ sort: key, direction: get("sort") === key && get("direction") !== "asc" ? "asc" : "desc" });
  const selected = view === "posts" && get("detail") ? summary.posts.find((row) => (row.id || "~") === get("detail")) : undefined;
  const notice = Object.hasOwn(notices, get("notice")) ? notices[get("notice")] : "";
  const failed = data.runs[0]?.status === "fallida";
  const stale = !demo && latest && Date.now() - new Date(latest.at).valueOf() > 10 * 60 * 1000;
  const syncLabel = demo ? "Datos de demostración" : failed || stale ? "Datos desactualizados" : latest ? "Google Sheets conectado" : "Sin datos sincronizados";
  const filteredView = view === "inicio" || view === "posts" || view === "ubicaciones";
  const ViewIcon = views[view].icon;
  return <div className="app-shell" data-module="ventas">
    <a className="skip" href="#contenido">Saltar al contenido</a>
    <aside className="sidebar">
      <Link className="brand-link" href={navTo("inicio")} aria-label="Nómada Logística, inicio"><Brand /></Link>
      <nav aria-label="Navegación principal">
        <div className="nav-group"><p>ANÁLISIS COMERCIAL</p>{renderNav(tabs.filter((item) => ["inicio", "posts", "ubicaciones"].includes(item)))}</div>
        <div className="nav-group"><p>GESTIÓN DE DATOS</p>{renderNav(tabs.filter((item) => ["calidad", "catalogo", "administracion"].includes(item)))}</div>
      </nav>
      <div className="profile">
        <div className="avatar" aria-hidden="true">{profile.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}</div>
        <div><strong>{profile.name}</strong><small>{roleNames[profile.role]}</small></div>
        {demo ? null : <form action={logout}><Button variant="ghost" size="icon" aria-label="Cerrar sesión"><LogOut size={17} /></Button></form>}
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <Link className="mobile-brand" href={navTo("inicio")} aria-label="Nómada Logística, inicio"><Brand /></Link>
        <form className="search" action="/ventas">
          <input type="hidden" name="view" value="posts" />
          {Object.entries(filters).filter(([key, value]) => key !== "query" && value).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label><Search size={18} /><input type="search" name="query" placeholder="Buscar Post ID, creativo o campaña" aria-label="Buscar Post ID, creativo o campaña" defaultValue={filters.query} /></label>
        </form>
        <span className="header-date"><CalendarDays size={16} /> {periodLabel(filters.from)} – {periodLabel(filters.to)}</span>
        <span className={demo || failed || stale || !latest ? "source-pill" : "source-pill healthy"}><i />{syncLabel}</span>
        {qualityAccess ? <Link className="button button-outline button-icon notification" href={navTo("calidad")} aria-label="Ver incidencias"><Bell size={18} /><i /></Link> : null}
        {demo ? null : <form className="mobile-logout" action={logout}><Button variant="outline" size="icon" aria-label="Cerrar sesión"><LogOut size={17} /></Button></form>}
      </header>
      <nav className="mobile-nav" aria-label="Navegación móvil">{renderNav(tabs)}</nav>
      <main className="content" id="contenido">
        <div className="heading">
          <span className="section-emblem" aria-hidden="true"><ViewIcon size={31} strokeWidth={1.75} /></span>
          <div className="heading-copy">
            <p className="eyebrow">{filteredView ? "ANÁLISIS COMERCIAL" : "GESTIÓN DE DATOS"}</p>
            <h1>{views[view].title}</h1>
            <p className="muted">{views[view].description}</p>
          </div>
          <div className="heading-actions">
            {filteredView && can(profile, "export") ? <a className="button button-outline" href={nav({}, "/api/export")}><Download size={16} /> Exportar CSV</a> : null}
            {view === "calidad" && !demo && can(profile, "sync") ? <form action={manualSync}><Button type="submit"><RefreshCw size={16} /> Sincronizar</Button></form> : null}
          </div>
        </div>
        {notice ? <p className="message" role="status">{notice}</p> : null}
        {filteredView ? <>
          <FilterForm view={view} filters={filters} options={data.options} location={location} />
          <div className="meta-line">
            <span><Activity size={14} /> Última carga {timestamp(latest?.at)} · Colombia</span>
            <span>Comparación {periodLabel(summary.previousFrom)} – {periodLabel(summary.previousTo)}</span>
          </div>
        </> : null}
        {view === "inicio" ? <>
          <Overview summary={summary} postsHref={navTo("posts")} locationsHref={navTo("ubicaciones")} />
          <div className="meta-line"><span><TriangleAlert size={14} /> {number(summary.totals.unattributed)} ventas sin atribución</span>
            <span>{number(summary.totals.cancelled)} cancelados · {number(summary.totals.returned)} devueltos</span></div>
        </> : null}
        {view === "posts" ? selected ? <Card>
          <CardHeader><div><CardTitle>{selected.name}</CardTitle><CardDescription>{selected.id || "Sin atribución"} · {selected.campaign || "Sin campaña"}</CardDescription></div>
            <Link className="text-link" href={nav({ detail: "" })}><ArrowLeft size={15} /> Volver al ranking</Link></CardHeader>
          <CardContent>
            <p className="detail-metrics">{number(selected.orders)} pedidos · {money(selected.revenue)} COP · {number(selected.previous)} pedidos en el periodo anterior</p>
            <h3>Destinos principales</h3>
          </CardContent>
          <MetricsTable rows={sorted(selected.cities, get("sort"), get("direction") !== "asc")} label="Ciudad" sortHref={sort} />
        </Card> : <Card>
          <CardHeader><div><CardTitle>Ranking de publicaciones</CardTitle><CardDescription>Incluye publicaciones del catálogo con cero pedidos.</CardDescription></div></CardHeader>
          <MetricsTable rows={sorted(summary.posts, get("sort"), get("direction") !== "asc")} label="Publicación" sortHref={sort} detailHref={(id) => nav({ detail: id })} />
        </Card> : null}
        {view === "ubicaciones" ? <Card>
          <CardHeader><div><CardTitle>Ranking de destinos</CardTitle><CardDescription>Participación sobre los pedidos válidos del periodo.</CardDescription></div>
            <div className="segments" aria-label="Tipo de destino">
              <Link aria-current={location === "city" ? "page" : undefined} href={nav({ location: "city" })}>Ciudades</Link>
              <Link aria-current={location === "region" ? "page" : undefined} href={nav({ location: "region" })}>Departamentos</Link>
            </div></CardHeader>
          <MetricsTable rows={sorted(location === "region" ? summary.regions : summary.cities, get("sort"), get("direction") !== "asc")}
            label={location === "region" ? "Departamento" : "Ciudad"} sortHref={sort} />
        </Card> : null}
        {view === "calidad" ? <Quality data={data} /> : null}
        {view === "catalogo" ? <Card>
          <CardHeader><div><CardTitle>Publicaciones registradas</CardTitle><CardDescription>Fuente CATALOGO_POST_IDS</CardDescription></div><span className="tag">{number(data.catalog.length)} ID</span></CardHeader>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Catálogo"><table>
            <thead><tr><th>Post ID</th><th>Creativo</th><th>Campaña</th><th>Producto</th><th>Estado</th></tr></thead>
            <tbody>{data.catalog.map((item) => <tr key={item.id}><td className="mono">{item.id}</td><td>{item.name}</td><td>{item.campaign || "—"}</td>
              <td>{item.product || "—"}</td><td><span className={item.active ? "tag success" : "tag"}>{item.active ? "Activo" : "Inactivo"}</span></td></tr>)}</tbody>
          </table>{data.catalog.length ? null : <p className="empty">No se han cargado publicaciones.</p>}</div>
        </Card> : null}
        {view === "administracion" ? <Administration members={members} events={events} /> : null}
      </main>
    </div>
  </div>;
}

function FilterForm({ view, filters, options, location }: { view: View; filters: Filters; options: Report["options"]; location: string }) {
  const selections = [
    { name: "post", label: "Post ID", placeholder: "Todos", values: options.post },
    { name: "city", label: "Ciudad", placeholder: "Todas", values: options.city },
    { name: "status", label: "Estado", placeholder: "Todos", values: options.status },
    { name: "campaign", label: "Campaña", placeholder: "Todas", values: options.campaign },
  ] as const;
  return <form key={JSON.stringify(filters) + view} className="filters" action="/ventas">
    <input type="hidden" name="view" value={view} />
    <input type="hidden" name="location" value={location} />
    {filters.query ? <div className="query-chip"><span>Buscar</span><input name="query" aria-label="Texto de búsqueda" defaultValue={filters.query} /></div> : null}
    <label>Desde<input type="date" name="from" defaultValue={filters.from} min="1900-01-01" max="2099-12-31" required /></label>
    <label>Hasta<input type="date" name="to" defaultValue={filters.to} min="1900-01-01" max="2099-12-31" required /></label>
    {selections.map(({ name, label, placeholder, values }) => <label key={name}>{label}
      <span className="select-wrap"><select name={name} defaultValue={filters[name]}>
        <option value="">{placeholder}</option>{name === "post" ? <option value="~">Sin atribución</option> : null}
        {[...new Set([...values, filters[name]])].filter((value) => value && value !== "~").sort().map((value) => <option key={value} value={value}>{value}</option>)}
      </select><ChevronDown size={13} /></span>
    </label>)}
    {view === "inicio" ? <label>Frecuencia<span className="select-wrap"><select name="grain" defaultValue={filters.grain}>
      <option value="day">Diaria</option><option value="week">Semanal</option><option value="month">Mensual</option>
    </select><ChevronDown size={13} /></span></label> : null}
    <Button type="submit" variant="outline"><Filter size={15} /> Aplicar</Button>
    <Link className="reset" href={"/ventas?view=" + view}>Limpiar</Link>
  </form>;
}

function Quality({ data }: { data: Report }) {
  function runRow(run: Run) {
    return <tr key={run.id}><td>{timestamp(run.at)}</td><td><span className={run.status === "exitosa" ? "tag success" : "tag danger"}>{run.status}</span></td>
      <td>{number(run.received)}</td><td>{number(run.accepted)}</td><td>{number(run.errors)}</td><td>{number(run.duration)} ms</td></tr>;
  }
  return <>
    <Card>
      <CardHeader><div><CardTitle>Sincronizaciones</CardTitle><CardDescription>Última carga válida en horario de Colombia · {timestamp(data.latest?.at)}</CardDescription></div><Database size={22} /></CardHeader>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Sincronizaciones"><table>
        <thead><tr><th>Fecha</th><th>Estado</th><th>Recibidas</th><th>Válidas</th><th>Incidencias</th><th>Duración</th></tr></thead>
        <tbody>{data.runs.map(runRow)}</tbody></table>
        {data.runs.length ? null : <p className="empty">Sin ejecuciones registradas.</p>}
      </div>
    </Card>
    <Card>
      <CardHeader><div><CardTitle>Incidencias de la última carga válida</CardTitle><CardDescription>Hasta 250 registros. Estados comerciales incluidos en el cálculo: {validStatuses().join(", ")}.</CardDescription></div></CardHeader>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Incidencias"><table>
        <thead><tr><th>Tipo</th><th>Referencia</th><th>Detalle</th></tr></thead>
        <tbody>{data.issues.map((item, index) => <tr key={index}><td>{item.kind}</td><td className="mono">{item.reference}</td><td>{item.detail}</td></tr>)}</tbody>
      </table>{data.issues.length ? null : <p className="empty">Sin incidencias registradas.</p>}</div>
    </Card>
  </>;
}

function Administration({ members, events }: { members: Profile[]; events: Awaited<ReturnType<typeof audit>> }) {
  return <>
    <Card>
      <CardHeader><div><CardTitle>Usuarios y roles</CardTitle><CardDescription>{demo ? "Perfiles de ejemplo" : "Cuentas habilitadas para el portal"}</CardDescription></div></CardHeader>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Usuarios"><table>
        <thead><tr><th>Nombre</th><th>Rol</th><th>Acceso</th><th>Permisos adicionales</th></tr></thead>
        <tbody>{members.map((user) => <tr key={user.id}><td><strong>{user.name}</strong>{!demo ? <small className="mono block">{user.id}</small> : null}</td>
          <td>{roleNames[user.role]}</td><td><span className={user.active ? "tag success" : "tag"}>{user.active ? "Activo" : "Suspendido"}</span></td>
          <td>{user.role === "principal" ? "Acceso completo" : [user.export && "Exportar", user.sync && "Sincronizar"].filter(Boolean).join(", ") || "—"}</td></tr>)}</tbody>
      </table></div>
    </Card>
    {!demo ? <>
      <Card><CardHeader><div><CardTitle>Asignar o actualizar un perfil</CardTitle><CardDescription>Usa el ID de una cuenta creada en InsForge Auth.</CardDescription></div></CardHeader>
        <CardContent><form action={updateProfile} className="admin-form">
          <label>ID de usuario<input name="id" required /></label><label>Nombre<input name="name" required maxLength={100} /></label>
          <label>Rol<select name="role"><option value="analista">Analista</option><option value="comercial">Comercial</option><option value="visualizador">Visualizador</option></select></label>
          <label className="check"><input type="checkbox" name="active" defaultChecked />Acceso activo</label>
          <label className="check"><input type="checkbox" name="export" />Permitir exportar a analista</label>
          <label className="check"><input type="checkbox" name="sync" />Permitir sincronizar a analista</label>
          <Button type="submit">Guardar acceso</Button>
        </form></CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Auditoría</CardTitle></CardHeader>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Auditoría"><table>
          <thead><tr><th>Fecha</th><th>Acción</th><th>Actor</th><th>Referencia</th></tr></thead>
          <tbody>{events.map((event, index) => <tr key={index}><td>{timestamp(event.at)}</td><td>{event.action}</td><td className="mono">{event.actor}</td><td className="mono">{event.target}</td></tr>)}</tbody>
        </table>{events.length ? null : <p className="empty">Aún no hay operaciones registradas.</p>}</div>
      </Card>
    </> : null}
  </>;
}
