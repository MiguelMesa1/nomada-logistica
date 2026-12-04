import type { ReactNode } from "react";
import Link from "next/link";
import {
  Activity, ArrowRightLeft, Bell, Box, CalendarDays, ClipboardCheck, ClipboardList, House,
  LayoutDashboard, Map, MapPin, Menu, MessageSquare, PackageSearch, RotateCcw, Search, Settings, Truck, TriangleAlert, UserRound, Warehouse,
} from "lucide-react";
import { logout } from "@/app/actions";
import { switchDemoRole } from "@/app/logistics-actions";
import { Brand } from "@/components/brand";
import { SourceSyncButton } from "@/components/source-sync-button";
import { ProfileAvatar } from "@/components/profile-avatar";
import { Button } from "@/components/ui/button";
import { InstallApp } from "@/components/pwa";
import { canAccess, labels, roles, sections, type LogisticsProfile, type Module, type Source } from "@/lib/logistics";
import type { SourceId } from "@/lib/logistics-sync";
import { demo } from "@/lib/store";

const icons = {
  turno: ClipboardCheck, alertas: Bell, inicio: House, asistente: MessageSquare, guias: LayoutDashboard, errores: TriangleAlert, insumos: Box, mapa: Map, tareas: ClipboardCheck,
  pqrs: ClipboardList, seguimiento: PackageSearch, novedades: Bell, oficina: Warehouse, cambios: ArrowRightLeft,
  devoluciones: RotateCcw, destinos: MapPin, administracion: Settings, perfil: UserRound,
};
const shortcuts: Record<LogisticsProfile["role"], Module[]> = {
  administrador: ["inicio", "guias", "pqrs", "turno"],
  bodega: ["inicio", "turno", "tareas", "guias"],
  pqrs: ["inicio", "pqrs", "novedades", "turno"],
  recuperacion: ["inicio", "destinos"],
};

export function ModuleEmblem({ id }: { id: Module }) {
  const Icon = icons[id];
  return <span className="section-emblem" aria-hidden="true"><Icon size={31} strokeWidth={1.75} /></span>;
}

const compactLabels: Partial<Record<Module, string>> = {
  guias: "Guías", pqrs: "PQRS", tareas: "Tareas", seguimiento: "Rastreo", oficina: "Retiros", destinos: "Destinos",
};
const warehouseShortcutLabels: Partial<Record<Module, string>> = { guias: "Tablero de bodega", tareas: labels.tareas };

function NavItem({ id, current, label = labels[id] }: { id: Module; current: Module; label?: string }) {
  const Icon = icons[id];
  return <Link className="nav-link" data-module={id} href={id === "inicio" ? "/" : "/?modulo=" + id} prefetch={false} aria-current={current === id ? "page" : undefined}>
    <Icon size={18} /><span>{label}</span>
  </Link>;
}

function Groups({ profile, current }: { profile: LogisticsProfile; current: Module }) {
  return Object.entries(sections).map(([name, modules]) => {
    const allowed = modules.filter((item) => canAccess(profile.role, item));
    return allowed.length ? <div key={name} className="nav-group">
      {name === "Inicio" ? null : <p>{name.toUpperCase()}</p>}
      {allowed.map((id) => <NavItem id={id} current={current} key={id} />)}
    </div> : null;
  });
}

function Account({ profile, current }: { profile: LogisticsProfile; current: Module }) {
  return <div className="log-account">
    <Link className="profile account-profile" href="/?modulo=perfil" aria-current={current === "perfil" ? "page" : undefined}>
      <ProfileAvatar profile={profile} />
      <div><strong>{profile.name}</strong><small>{roles[profile.role]}</small><span>Mi perfil</span></div>
    </Link>
    {demo ? <form action={switchDemoRole} className="role-form">
      <label>Perfil de demostración<select name="role" defaultValue={profile.role} key={profile.role}>
        {Object.entries(roles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label><Button variant="outline" type="submit">Cambiar</Button>
    </form> : <form action={logout}><Button variant="outline" type="submit">Cerrar sesión</Button></form>}
  </div>;
}

const sourceClock = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function HeaderSource({ id, name, latest, canSync }: { id: SourceId; name: string; latest: Source | null; canSync: boolean }) {
  const healthy = !demo && !latest?.error && Boolean(latest?.at);
  const syncDate = latest?.at ? sourceClock.format(new Date(latest.at)) : "";
  const status = name + " · " + (demo ? "demo" : latest?.error ? ["desactualizado", syncDate].filter(Boolean).join(" · ") : syncDate || "pendiente");
  const sourceClass = "source-pill" + (healthy ? " healthy" : "") + (id === "master" ? " master-source" : "");
  const label = <><i aria-hidden="true" /><span>{demo || !syncDate ? status : <>
    {name}{latest?.error ? " · Desactualizado" : null} <time dateTime={latest?.at}>{syncDate}</time>
  </>}</span></>;
  return canSync ? <SourceSyncButton id={id} name={name} className={sourceClass} status={status}>{label}</SourceSyncButton> :
    <span className={sourceClass} title={status}>{label}</span>;
}

type SourceSnapshot = { effi: Source | null; masterSource: Source | null };

function SourceIndicators({ sources, canSync, compact = false }: { sources: SourceSnapshot; canSync: boolean; compact?: boolean }) {
  const sourceProblem = !demo && (sources.effi?.error || sources.masterSource?.error);
  const awaitingSource = !demo && (!sources.effi?.at || !sources.masterSource?.at);
  const sourceSummary = sourceProblem ? "Datos desactualizados" : awaitingSource ? "Datos pendientes" : "Fuentes";
  const sourceItems = <>
    <HeaderSource id="effi" name="Effi" latest={sources.effi} canSync={canSync} />
    <HeaderSource id="master" name="Master Key" latest={sources.masterSource} canSync={canSync} />
  </>;
  return compact ? <details className="compact-sources">
    <summary className={sourceProblem || awaitingSource ? "source-warning" : undefined}>
      <Activity size={15} aria-hidden="true" />{sourceSummary}
    </summary>
    <div className="log-header-sources">{sourceItems}</div>
  </details> : sourceItems;
}

export function LogisticsShell({ profile, current, date, children, sources }: {
  profile: LogisticsProfile; current: Module; date: string; children: ReactNode; sources: SourceSnapshot;
}) {
  const searchModule = current === "guias" || current === "seguimiento" || current === "destinos" ? current
    : canAccess(profile.role, "seguimiento") ? "seguimiento" : canAccess(profile.role, "guias") ? "guias" : "destinos";
  const coverageSearch = searchModule === "destinos";
  const searchLabel = coverageSearch ? "Consultar cobertura" : "Buscar guía";
  const dateLabel = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));
  const canSync = !demo && canAccess(profile.role, "administracion");
  return <div className="app-shell logistics" data-module={current}>
    <a className="skip" href="#contenido">Saltar al contenido</a>
    <aside className="sidebar">
      <Link className="brand-link" href="/" aria-label="Nómada Logística, inicio"><Brand /></Link>
      <nav aria-label="Navegación principal"><Groups profile={profile} current={current} /></nav>
      <Account profile={profile} current={current} />
    </aside>
    <div className="workspace">
      <header className="topbar">
        <Link className="mobile-brand" href="/" aria-label="Nómada Logística, inicio"><Brand /></Link>
        <form className="search workspace-search" action="/" key={searchModule}>
          <input type="hidden" name="modulo" value={searchModule} />
          <label htmlFor="workspace-search-input">{searchLabel}</label>
          <input id="workspace-search-input" name="buscar" type="search" maxLength={120} enterKeyHint="search"
            placeholder={coverageSearch ? "Municipio o transportadora" : "Guía, pedido o remisión"} />
          <button type="submit" aria-label={searchLabel}><Search size={17} aria-hidden="true" /></button>
        </form>
        <span className="header-date"><CalendarDays size={16} /> {dateLabel}</span>
        <div className="log-header-sources desktop-sources"><SourceIndicators sources={sources} canSync={canSync} /></div>
        <div className="log-header-actions">
          <SourceIndicators sources={sources} canSync={canSync} compact />
          <InstallApp />
          {canAccess(profile.role, "novedades") ? <Link className="button button-outline button-icon notification" href="/?modulo=turno&vistaTurno=novedades" aria-label="Ver novedades por atender"><Bell size={18} /></Link> : null}
          <Link className="mobile-avatar" href="/?modulo=perfil" aria-label="Mi perfil" aria-current={current === "perfil" ? "page" : undefined}>
            <ProfileAvatar profile={profile} />
          </Link>
        </div>
      </header>
      <main className="content" id="contenido">{children}</main>
    </div>
    <nav className="log-bottom" aria-label="Accesos rápidos">
      {shortcuts[profile.role].filter((id) => canAccess(profile.role, id)).map((id) =>
        <NavItem id={id} current={current} label={(profile.role === "bodega" ? warehouseShortcutLabels[id] : undefined) ?? compactLabels[id]} key={id} />)}
      <details className="log-menu" key={current}>
        <summary><Menu size={19} />Menú</summary>
        <div className="log-menu-panel">
          <div className="log-menu-heading"><Truck size={18} /><strong>Módulos</strong></div>
          <Groups profile={profile} current={current} />
          <Account profile={profile} current={current} />
        </div>
      </details>
    </nav>
  </div>;
}
