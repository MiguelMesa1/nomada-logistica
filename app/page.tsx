import Image from "next/image";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LogisticsShell, ModuleEmblem } from "@/components/logistics-shell";
import { ConnectionNotice } from "@/components/connection-notice";
import { DestinationCoverageView } from "@/components/destination-coverage";
import { EffiOperations, EffiReturns, ReturnReasonsPanel, TrackingTimeline } from "@/components/effi-insights";
import { GuideAlerts } from "@/components/delivery-inboxes";
import { ShiftInbox } from "@/components/shift-inbox";
import { ChangeQueue } from "@/components/change-queue";
import { effiDailyDispatches, effiGuideHistory, effiTrackingDeparture, findEffiTrackingSelection } from "@/lib/effi-insights";
import { GuidePackageDetails } from "@/components/guide-package-details";
import { LogisticsAssistant } from "@/components/logistics-assistant";
import { LogybotHistory } from "@/components/logybot-history";
import { LogybotModelSettings } from "@/components/logybot-model-settings";
import { ProfileSettings } from "@/components/profile-avatar";
import { evidenceError } from "@/lib/evidence-limits";
import { isTransientDatabaseError } from "@/lib/database";
import { destinationCarriers } from "@/lib/destination-coverage";
import { coverageForDestinations, enabledDestinationCarriers } from "@/lib/destination-settings";
import { guideModules } from "@/lib/guide-page";
import { AdminView, DestinationsView, GuideView, LogisticsHome, MapView, TrackingExpedient, WorkView } from "@/components/logistics-views";
import { StockView } from "@/components/stock-view";
import { CalcasView } from "@/components/calcas-view";
import { OfficeNavigation, OfficeReports, officeGuideRecipient } from "@/components/office-operations";
import { logisticsProfile } from "@/lib/logistics-auth";
import { passwordMessages } from "@/lib/logistics-passwords";
import { canAccess, guideStatusCode, guideWithStatusDates, labels, pendingDispatchReasonType, returnReasonType, sections, workflow, type Guide, type LogisticsProfile, type Module } from "@/lib/logistics";
import { logisticsAudit, logisticsData, logisticsGuideDashboard, logisticsGuidePage, logisticsRecords, logisticsSources, logisticsUsers, logisticsWarehousePlan } from "@/lib/logistics-store";
import { bogotaDate } from "@/lib/format";
import { demo } from "@/lib/store";
import { isNoveltyCase } from "@/lib/novelty-case";
import { isOpenManagement } from "@/lib/logistics";

const descriptions: Record<Module, string> = {
  turno: "Pendientes del área y próximos contactos, en orden de atención.",
  alertas: "Revisa entregas vencidas, recogidas por verificar y guías sin movimiento.",
  inicio: "Control de despacho, bodega y seguimiento operativo.",
  asistente: "Resuelve preguntas sobre la operación de Nómada.",
  guias: "Consulta los despachos de hoy y las guías pendientes de días anteriores.",
  errores: "Se registran automáticamente cuando el motivo de un cambio en Movimientos trans es «Error de bodega».",
  insumos: "Consulta las existencias de bodega y registra entradas y salidas.",
  calcas: "Consulta las referencias, sus fotos y existencias de calcas.",
  mapa: "Zonas, estanterías y posiciones de bodega.",
  tareas: "Actividades del turno, prioridades y vencimientos.",
  pqrs: "Radicados, gestiones, evidencias y soluciones.",
  seguimiento: "Consulta el expediente de cada guía y su documento de origen.",
  novedades: "Guías con novedad reportada por Effi.",
  oficina: "Gestiones de guías pendientes de retiro en oficina.",
  cambios: "Revisión y decisión de cambios de producto.",
  devoluciones: "Guías marcadas en devolución por Effi.",
  destinos: "Cobertura contraentrega por ruta y transportadora.",
  administracion: "Accesos, auditoría y estado de las fuentes.",
  perfil: "Edita tu nombre y elige el personaje que aparece junto a tu cuenta.",
};
const messages: Record<string, string> = {
  "coordinadora-recaudo": "En Destinos, Coordinadora solo admite registros con recaudo.",
  ...passwordMessages,
  "turno-guardado": "Gestión guardada en el historial.", "contacto-invalido": "Revisa la fecha y hora del próximo contacto en Colombia.",
  "alerta-cambio": "La guía ya no cumple el umbral de alerta. Actualiza el listado.",
  "umbral-guardado": "Umbral de alerta actualizado.", "umbral-error": "No se pudo guardar el umbral. Revisa los días y vuelve a intentar.",
  guardado: "Cambio guardado.", permiso: "Tu perfil no tiene permiso para abrir este módulo.",
  invalido: "Revisa los datos requeridos para guardar el registro.",
  "pqrs-eliminado": "Caso de Movimientos trans eliminado.",
  "pqrs-tomado": "Caso asignado a ti. Lo encontrarás en Mis pendientes.",
  "pqrs-no-disponible": "El caso ya está asignado o finalizado.",
  "oficina-eliminada": "Gestión de oficina eliminada.",
  archivo: evidenceError,
  saldo: "El movimiento supera el saldo disponible o el límite de inventario.", failed: "La fuente no respondió con datos válidos.",
  "insumo-creado": "Insumo creado.",
  "insumo-editado": "Insumo actualizado.",
  "insumo-eliminado": "Insumo eliminado del inventario. Su historial permanece en el Kardex.",
  "insumo-nombre-existe": "Ya existe un insumo con ese nombre.",
  "insumo-no-disponible": "El insumo ya no está disponible o sus datos cambiaron. Revisa el saldo actual.",
  "insumo-existe": "Ya existe un insumo con ese nombre. Usa Registrar ingreso para agregarle existencias.",
  "ingreso-registrado": "Ingreso registrado.",
  "egreso-registrado": "Egreso registrado.",
  busy: "Ya hay una sincronización en curso.",
  avatar: "Tu avatar quedó guardado.",
  nombre: "Tu nombre quedó guardado.",
  "nombre-invalido": "Escribe un nombre válido de hasta 100 caracteres.",
  "error-desde-cambios": "Selecciona «Error de bodega» al registrar un cambio en Movimientos trans.",
  "cambio-error-guardado": "Cambio guardado y registrado en Errores de empaque.",
  "motivo-devolucion-guardado": "Motivo de devolución actualizado.",
  "motivo-pendiente-guardado": "Motivo del pendiente actualizado.",
  "guia-ya-despachada": "La guía no está disponible como pendiente de días anteriores.",
  "zona-guardada": "Zona y productos actualizados.",
  "tarea-editada": "Tarea actualizada.",
  "tarea-movida": "Tarea movida a la etapa seleccionada.",
  "tarea-nota": "Nota guardada en el historial de la tarea.",
  "tarea-eliminada": "Tarea eliminada.",
  "tarea-no-disponible": "La tarea ya no está disponible o el responsable seleccionado no está activo.",
  "modelo-guardado": "Modelo de Logybot actualizado.",
  "tasa-actualizada": "Tasa consultada en Effi.",
  "tasa-no-disponible": "No se pudo actualizar la tasa. Si hay un corte guardado, seguirá disponible.",
  "modelo-invalido": "Selecciona un modelo del catálogo actual de OpenAI.",
  "modelos-no-disponibles": "No se pudo verificar el catálogo de OpenAI. Sigue activo el modelo anterior.",
  "modelo-error": "No se pudo guardar el modelo de Logybot.",
  "transportadora-no-disponible": "Esa transportadora no está disponible en Destinos contraentrega.",
  "transportadora-habilitada": "Transportadora habilitada y cobertura inicial guardada en caché.",
  "transportadora-deshabilitada": "Transportadora deshabilitada.",
  "transportadora-error": "No se pudo cambiar la configuración de la transportadora.",
  "usuario-creado": "Usuario creado. Ya puede ingresar con su correo y contraseña.",
  "usuario-existe": "Ya hay una cuenta con ese correo. Si no aparece en Usuarios y roles, vuelve a intentar con la misma contraseña inicial.",
  "usuario-validacion": "Revisa el correo, el nombre, los roles y la contraseña. La contraseña debe cumplir la política de acceso.",
  "usuario-config": "Falta configurar el acceso de administración a InsForge para crear cuentas.",
  "usuario-auth-permiso": "InsForge rechazó el alta administrativa. Revisa la credencial de administración del portal.",
  "usuario-auth-limite": "InsForge limitó temporalmente las solicitudes de alta. Espera antes de volver a intentarlo.",
  "usuario-error": "No se pudo crear el usuario. Intenta de nuevo.",
  "usuario-incompleto": "El alta quedó pendiente. Intenta completar el registro con el mismo correo y la misma contraseña inicial.",
  "usuario-demo": "El alta de usuarios está disponible en el portal con una cuenta administradora real.",
};
const eventModules = ["pqrs", "errores", "oficina", "cambios"] as const;

function TrackingLoading({ children }: { children: string }) {
  return <p className="muted tracking-loading" role="status">{children}</p>;
}

async function TrackingSelection({ selected, query, today, eventTypes, showPqrs, effiAt }: {
  selected: Guide | null; query: URLSearchParams; today: string; eventTypes: string[]; showPqrs: boolean; effiAt?: string;
}) {
  const search = query.get("buscar") ?? "";
  const live = !demo ? await findEffiTrackingSelection(selected?.id ?? query.get("guia") ?? "", search.trim()).catch(() => undefined) : null;
  const guide = live?.guide ?? selected;
  if (!guide && live === undefined) return <p className="message" role="status">No se pudo consultar Effi. Vuelve a buscar la guía en unos momentos.</p>;
  if (!guide) return <p className="message" role="status">No se encontró un expediente único. Verifica el número de guía o selecciónala en el listado.</p>;
  const records = logisticsRecords(eventTypes, { guideRefs: [guide.id, guide.number, guide.reference].filter(Boolean) });
  const recent = demo ? Promise.resolve(null) : effiGuideHistory(guide, today, 1).catch(() => null);
  const dispatch = guide.dispatchDate || (selected?.relation === guide.relation ? selected?.dispatchDate : undefined);
  const departure = dispatch ? Promise.resolve(dispatch) : !demo && guide.active && guide.dispatchRelation
    ? effiTrackingDeparture(guide.dispatchRelation).catch(() => "") : Promise.resolve("");
  return <div className="tracking-detail" id="expediente-guia">
    {!demo && !live ? <p className="muted" role="status">Estado del último corte guardado. Effi no confirmó un estado más reciente.</p> : null}
    <div className="tracking-package"><Suspense key={guide.id} fallback={<TrackingLoading>Consultando datos del paquete…</TrackingLoading>}>
      <GuidePackageDetails guide={guide} initial={live?.packageInfo ?? null} />
    </Suspense></div>
    <Suspense key={guide.id + ":" + (query.get("paginaEffi") ?? "1")} fallback={<TrackingLoading>Consultando el historial de Effi…</TrackingLoading>}>
      <TrackingTimeline guide={guide} today={today} records={records} query={query} recentHistory={recent} departure={departure} />
    </Suspense>
    <Suspense fallback={<p className="muted tracking-linked" role="status">Consultando registros vinculados…</p>}>
      {Promise.all([records, recent, departure]).then(([items, history, dispatchDate]) => {
        const latest = history?.rows.toSorted((a, b) => b.at.localeCompare(a.at));
        const datedStates = latest?.flatMap(({ at, globalState }) => {
          const state = guideStatusCode(globalState);
          const instant = new Date(at);
          return state && Number.isFinite(instant.valueOf()) ? [{ state, date: at.length === 10 ? at : bogotaDate(instant) }] : [];
        }) ?? [];
        const current = guideWithStatusDates({ ...guide, dispatchDate }, selected, datedStates);
        return <TrackingExpedient selected={current} today={today}
          carrierStatus={latest?.find((event) => event.state)?.state} records={items} effiAt={effiAt} showPqrs={showPqrs} />;
      })}
    </Suspense>
  </div>;
}

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function LogisticsPage(props: PageProps) {
  try {
    return await loadLogisticsPage(props);
  } catch (error) {
    if (!isTransientDatabaseError(error)) throw error;
    return <main className="route-loading"><ConnectionNotice /></main>;
  }
}

async function loadLogisticsPage({ searchParams }: PageProps) {
  const [profile, params] = await Promise.all([logisticsProfile(), searchParams]);
  if (!profile) redirect("/login");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" && (value || key === "origen")) query.set(key, value.slice(0, 120));
  }
  const requested = query.get("modulo") ?? "";
  if (requested === "comparativo") {
    const city = query.get("ciudad");
    redirect("/?" + new URLSearchParams({ modulo: "destinos", ...(city ? { buscar: city } : {}) }));
  }
  if (requested === "turno" && profile.role === "bodega") redirect("/?modulo=tareas");
  if (requested === "turno" && profile.role === "recuperacion") redirect("/?modulo=destinos");
  if (requested === "alertas" && query.get("bandeja") === "oficina" && canAccess(profile.role, "oficina")) redirect("/?modulo=oficina");
  if (requested === "oficina" && query.get("vista") === "gestiones" && !query.has("nuevo") && !query.has("registro")) {
    query.delete("vista");
    query.set("vistaOficina", "activas");
    redirect("/?" + query);
  }
  if (query.get("estadoCaso") === "finalizados" && (requested === "oficina" || requested === "novedades")) {
    query.delete("estadoCaso");
    query.set(requested === "oficina" ? "vistaOficina" : "vistaNovedad", "finalizadas");
    redirect("/?" + query + (requested === "oficina" ? "#mis-casos-oficina" : "#effi-consulta"));
  }
  if (requested === "novedades" && !query.has("vistaTurno") && (query.get("vistaNovedad") === "guias" || query.has("guia"))) {
    const guide = query.get("guia");
    redirect(guide && canAccess(profile.role, "seguimiento") ? "/?" + new URLSearchParams({ modulo: "seguimiento", guia: guide }) : "/?modulo=novedades");
  }
  const module = Object.hasOwn(labels, requested) ? requested as Module : "inicio";
  if (!canAccess(profile.role, module)) redirect("/?aviso=permiso");
  if (module === "pqrs" && query.has("novedad")) {
    redirect("/?" + new URLSearchParams({ modulo: "novedades", novedad: query.get("novedad") ?? "", novedadGuia: query.get("guia") ?? "" }) + "#detalle-novedad");
  }
  const admin = profile.role === "administrador";
  const date = bogotaDate();
  const section = Object.entries(sections).find(([, modules]) => (modules as readonly string[]).includes(module))?.[0] ?? "";
  const notice = query.get("aviso") ?? "";
  const assistantInHeader = module === "devoluciones" || module === "oficina" || module === "novedades";
  const showAssistant = canAccess(profile.role, "asistente");
  const assistantEnabled = showAssistant;
  const [content, sources] = await Promise.all([
    renderModuleContent({ profile, module, query, date, admin, notice, assistantInHeader, showAssistant, assistantEnabled }),
    logisticsSources().catch((error) => {
      if (!isTransientDatabaseError(error)) throw error;
      return { effi: { at: "", error: true }, masterSource: { at: "", error: true } };
    }),
  ]);
  return <LogisticsShell profile={profile} current={module} date={date} sources={sources}>
    <div className="heading" data-board={["inicio", "guias", "tareas"].includes(module) ? module : undefined}>
      {!(["inicio", "guias", "tareas"].includes(module)) && <ModuleEmblem id={module} />}
      <div className="heading-copy">
      {module === "inicio" || section ? <p className="eyebrow">{module === "inicio" ? "NÓMADA LOGÍSTICA" : section.toUpperCase()}</p> : null}
      <h1>{module === "inicio" ? "Centro de operaciones" : labels[module]}</h1>
      <p className="muted">{descriptions[module]}</p>
    </div>{module === "inicio" ? <Image className="board-mascot" src="/nomada-tablero.webp" alt="" width={240} height={221} unoptimized loading="eager" /> : null}
      {assistantInHeader && showAssistant ? <LogisticsAssistant key={profile.id} role={profile.role} floating inHeader enabled={assistantEnabled} /> : null}
    </div>
    {Object.hasOwn(messages, notice) ? <p className="message" role="status">{messages[notice]}</p> : null}
    {content}
  </LogisticsShell>;
}

async function renderModuleContent({ profile, module, query, date, admin, notice, assistantInHeader, showAssistant, assistantEnabled }: {
  profile: LogisticsProfile; module: Module; query: URLSearchParams; date: string; admin: boolean; notice: string;
  assistantInHeader: boolean; showAssistant: boolean; assistantEnabled: boolean;
}) {
  if (module === "calcas") return <CalcasView profile={profile} query={query} />;
  if (module === "turno") return <Suspense fallback={<TrackingLoading>Cargando pendientes del turno…</TrackingLoading>}>
    <ShiftInbox profile={profile} query={query} />
  </Suspense>;
  const guideView = guideModules.find((candidate) => candidate === module && candidate !== "novedades");
  const officeWork = module === "oficina" && (query.get("vista") === "gestiones" || query.has("nuevo") || query.has("registro"));
  const recordView = Object.hasOwn(workflow, module) && (module !== "oficina" || officeWork) ? module as keyof typeof workflow : undefined;
  const eventTypes = eventModules.filter((candidate) => canAccess(profile.role, candidate)).flatMap((candidate) => [candidate, "event:" + candidate]);
  const tracking = guideView === "seguimiento";
  const opensGuide = Boolean(guideView && (query.get("guia") || tracking && query.get("buscar")));
  let types: string[] = [];
  if (recordView) types = [recordView, "event:" + recordView];
  if (module === "inicio") types = (["tareas", "pqrs"] as const).filter((candidate) => canAccess(profile.role, candidate));
  if (module === "insumos") types = ["movimiento"];
  if (module === "mapa" || module === "destinos") types = [module];
  const homeGuides = module === "inicio" && canAccess(profile.role, "guias");
  const dispatchRequest = !demo && (module === "guias" || homeGuides)
    ? effiDailyDispatches(date).catch(() => null) : Promise.resolve(null);
  const listRequest = guideView === "guias" ? dispatchRequest.then((dispatches) => logisticsGuidePage(guideView, date, query, dispatches?.guides))
    : guideView ? logisticsGuidePage(guideView, date, query) : Promise.resolve(null);
  const dataOptions = {
    guides: module === "cambios" && query.get("nuevo") === "1",
    recentGuides: module === "pqrs" && query.get("nuevo") === "1",
    recordGuides: officeWork || module === "pqrs" || module === "errores" || module === "cambios",
    focus: module === "pqrs" ? query.get("caso") ?? undefined : officeWork ? query.get("registro") ?? undefined
      : module === "tareas" ? query.get("editar") ?? query.get("eliminar") ?? query.get("tarea") ?? undefined : undefined,
    stock: module === "insumos",
    homeSummary: module === "inicio",
    taskBoard: module === "tareas",
    excludeNovelty: module === "pqrs" || module === "inicio",
    assigned: profile.role === "bodega" ? profile.id : undefined,
  };
  const dataRequest = opensGuide && !tracking ? listRequest.then((page) => page?.selected
    ? logisticsData(module === "devoluciones" ? [...eventTypes, returnReasonType] : eventTypes,
      { ...dataOptions, guideRefs: [page.selected.id, page.selected.number].filter(Boolean) })
    : logisticsData(types, dataOptions)) : logisticsData(types, dataOptions);
  const guideReasons = (module === "guias" && query.get("estado") === "arrastre") || module === "devoluciones" ? listRequest.then((page) => {
    const refs = [...(page?.rows ?? []).map(({ id }) => id), ...(page?.selected ? [page.selected.id] : [])];
    return refs.length ? logisticsRecords([module === "guias" ? pendingDispatchReasonType : returnReasonType], { guideRefs: [...new Set(refs)] }) : [];
  }) : [];
  const officeReference = query.get("retiro");
  const [data, guidePage, users, audit, warehousePlan, coverage, dispatches, returnChanges, classifications, recipient, dashboard] = await Promise.all([
    dataRequest,
    listRequest,
    admin && (module === "administracion" || module === "tareas") || module === "oficina" || module === "pqrs" ||
      module === "novedades" ? logisticsUsers(module === "administracion") : [],
    module === "administracion" ? logisticsAudit() : [],
    module === "mapa" ? logisticsWarehousePlan() : null,
    module === "destinos" ? enabledDestinationCarriers().then((enabled) => coverageForDestinations(query, enabled)) : null,
    module === "guias" ? dispatchRequest : null,
    module === "devoluciones" && canAccess(profile.role, "cambios") ? logisticsData(["cambios", "event:cambios"], { recordGuides: true }) : null,
    guideReasons,
    officeWork && query.get("nuevo") === "1" && officeReference ? officeGuideRecipient(officeReference) : undefined,
    homeGuides ? logisticsGuideDashboard(date) : null,
  ]);
  const passwordError = Object.hasOwn(passwordMessages, notice) && notice !== "clave-guardada";
  if (module === "pqrs" && query.has("caso")) {
    const novelty = data.records.find((record) => record.id === query.get("caso") && isNoveltyCase(record));
    if (novelty) redirect("/?" + new URLSearchParams({ modulo: "novedades", novedadCaso: novelty.id,
      ...(isOpenManagement("pqrs", novelty.state) ? {} : { vistaNovedad: "finalizadas" }) }) + "#detalle-novedad");
  }
  return <>
    {module === "inicio" ? <LogisticsHome today={date} data={data} profile={profile} dashboard={dashboard} dispatches={!demo && homeGuides ? dispatchRequest : undefined} /> : null}
    {module === "alertas" ? <Suspense fallback={<TrackingLoading>Consultando guías en Effi…</TrackingLoading>}>
      <GuideAlerts today={date} profile={profile} query={query} />
    </Suspense> : null}
    {module === "devoluciones" ? <>
      <EffiReturns today={date} query={query} />
      <Suspense fallback={<p className="muted">Consultando motivos de devolución…</p>}>
        <ReturnReasonsPanel today={date} month={query.get("periodo") ?? ""} reason={query.get("motivo") ?? ""} />
      </Suspense>
    </> : null}
    {module === "novedades" || module === "guias" && query.get("consulta") === "despachos" ? (
      <Suspense fallback={<p className="muted">Consultando Effi…</p>}>
        <EffiOperations kind={module === "novedades" ? "novedades" : "despachos"} today={date} query={query}
          showCases={canAccess(profile.role, "pqrs")} showTracking={canAccess(profile.role, "seguimiento")} profile={profile} users={users} />
      </Suspense>
    ) : null}
    {guideView && guidePage ? <GuideView module={guideView} data={data} page={guidePage} query={query} today={date}
      classifications={classifications}
      showTracking={canAccess(profile.role, "seguimiento")}
      dispatchAt={demo ? undefined : dispatches?.at ?? null}
      trackingResult={tracking && opensGuide && (guidePage.selected || guidePage.matches.length < 2) ? <Suspense key={query.get("guia") ?? query.get("buscar") ?? ""} fallback={<TrackingLoading>Buscando el expediente de la guía…</TrackingLoading>}>
        <TrackingSelection selected={guidePage.selected} query={query} today={date} eventTypes={eventTypes}
          showPqrs={canAccess(profile.role, "pqrs")} effiAt={data.effi?.at} />
      </Suspense> : null} /> : null}
    {returnChanges ? <ChangeQueue records={returnChanges.records} guides={returnChanges.guides} query={query} embedded /> : null}
    {module === "oficina" ? <>
      <OfficeNavigation work={officeWork} register={query.get("nuevo") === "1"} personal={!officeWork && ["activas", "mias"].includes(query.get("vistaOficina") ?? "")}
        archive={!officeWork && query.get("vistaOficina") === "finalizadas"} />
      {!officeWork ? <Suspense fallback={<p className="muted tracking-loading" role="status">{query.get("vistaOficina") === "mias" ? "Cargando tus casos de Oficina…" : "Consultando retiros pendientes en Effi…"}</p>}>
        <OfficeReports today={date} query={query} syncAt={data.effi?.at} profile={profile} users={users} />
      </Suspense> : null}
    </> : null}
    {!assistantInHeader && showAssistant ? <LogisticsAssistant key={profile.id} role={profile.role} floating={module !== "asistente"} enabled={assistantEnabled} /> : null}
    {recordView ? <WorkView module={recordView} data={data} users={users} profile={profile} query={query} recipient={recipient} today={date} /> : null}
    {module === "insumos" ? <StockView stock={data.stock} records={data.records} query={query} feedback={messages[notice]} /> : null}
    {module === "mapa" ? warehousePlan?.length
      ? <MapView records={data.records} plan={warehousePlan} editable={admin} selectedZone={query.get("zona") ?? ""} />
      : <p className="warning" role="status">El plano operativo de bodega no está disponible.</p> : null}
    {coverage ? <>
      <DestinationCoverageView coverage={coverage} today={date} syncAt={data.effi?.at} settings={admin ? destinationCarriers() : undefined}
        settingsOpen={["transportadora-habilitada", "transportadora-deshabilitada", "transportadora-error"].includes(notice)} />
      <DestinationsView records={data.records} search={query.get("buscar") ?? ""} editable={admin} carriers={coverage.carriers} />
    </> : null}
    {module === "administracion" ? <>
      <LogybotModelSettings actor={profile} open={query.get("modelos") === "1"} />
      <LogybotHistory actor={profile} users={users} query={query} />
      <AdminView users={users} actorId={profile.id} data={data} audit={audit} demo={demo} />
    </> : null}
    {module === "perfil" ? <ProfileSettings profile={profile} passwordError={passwordError} choosingPhoto={query.get("editarFoto") === "1"} /> : null}
  </>;
}
