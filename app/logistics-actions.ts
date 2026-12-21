"use server";

import { savePickupRule } from "@/lib/pickup-settings";
import { createHash, randomUUID } from "node:crypto";
import { refresh, revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authActions } from "@/lib/auth";
import { readAvatar } from "@/lib/avatars";
import { contactInstant, shiftNoticeUrl } from "@/lib/shift";
import { isTaskArea } from "@/lib/logistics";
import { alertCaseTitles, indexAlertCases, linkedAlertCase } from "@/lib/alert-cases";
import { officeFilterFields } from "@/lib/delivery-alerts";
import { isLogisticsRole, logisticsRoleCookie, logisticsRoleSelection } from "@/lib/logistics";
import { carrierName, defaultIdleDays, idleAlert, maxIdleDays } from "@/lib/carrier-metrics";
import { idleLimits, saveIdleLimit } from "@/lib/carrier-settings";
import { availableDestinationCarriers, enabledDestinationCarriers, saveDestinationCarrier, warmDestinationCarrier } from "@/lib/destination-settings";
import { lastCarrierMovement, effiDispatchCacheTag, effiTrackingCacheTag, effiNoveltyByKey, effiNoveltyCacheTag, findEffiTrackingGuide } from "@/lib/effi-insights";
import { effiPeriod, refreshReturnSnapshot } from "@/lib/effi-return-snapshots";
import { prepareEvidence } from "@/lib/evidence";
import { createLogisticsAccount } from "@/lib/logistics-accounts";
import { logisticsProfile } from "@/lib/logistics-auth";
import { changeLogisticsPassword } from "@/lib/logistics-passwords";
import { canAccess, canManagePackingErrors, canSyncLogisticsSource, changeReasons, isNamedTaskAssignee, isOpenManagement, isPriorPendingDispatch, isReturnReason, pendingDispatchReasonLimit, profileNameMaxLength, roles, unclassifiedReturn, warehouseErrorReason, workflow, workPriorities, type Module, type WorkRecord } from "@/lib/logistics";
import { changeRecord, claimManagement, changeUser, createStockItem, editStockItem, logisticsGuideById, logisticsRecords, removeStockItem, removeWorkRecord, savePendingDispatchReason, saveRecord, saveReturnReason, saveStock, saveTaskDetails, saveWarehouseZone, startManagement } from "@/lib/logistics-store";
import { saveShiftNotice } from "@/lib/logistics-store";
import { isNoveltyCase, linkedNoveltyCases, manualNoveltyMarker, noveltySourceLabel, reportedNovelties } from "@/lib/novelty-management";
import { sourceIds, syncLogistics, type SourceId } from "@/lib/logistics-sync";
import { addDays, bogotaDate, validDate } from "@/lib/format";
import { database, demo, isForeignKeyViolation } from "@/lib/store";
import { resolveStockReason } from "@/lib/stock-movement-reasons";
import { warehouseProductsLimit, warehouseZoneNameLimit } from "@/lib/warehouse-plan";
import { warehouseLayout } from "@/lib/warehouse-layout";
import { workRecordFields } from "@/lib/work-record-fields";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const guideStorageKey = /^\d{1,32}:\d{1,32}:\d{1,32}$/;
const stableWorkId = (...parts: string[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32)
  .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
const managementSubmission = (form: FormData, actor: string) => {
  const submission = field(form, "submission");
  return uuid.test(submission) ? stableWorkId("management", actor, submission) : randomUUID();
};
const route = (module: Module, notice = "") => "/?modulo=" + module + (notice ? "&aviso=" + notice : "");
const types = ["tareas", "pqrs", "errores", "oficina", "cambios", "mapa", "destinos"] as const;
type RecordType = typeof types[number];
const allStates: Record<RecordType, readonly string[]> = {
  ...workflow, mapa: ["Disponible", "Ocupada", "Operativa", "Revisar"],
  destinos: ["Con recaudo", "Sin recaudo", "Por confirmar"],
};

async function requireModule(module: Module) {
  const profile = await logisticsProfile();
  if (!profile) redirect("/login");
  if (!canAccess(profile.role, module)) redirect(route("inicio", "permiso"));
  return profile;
}

function readContact(form: FormData, state: string, back: (notice: string) => string) {
  const local = field(form, "contact");
  if (!local) return field(form, "finishContact") === "1" ? "" : undefined;
  const next = contactInstant(local, Date.now());
  if (!next || ["Resuelto", "Cerrado", "Gestión finalizada", "Completada", "Cancelada"].includes(state)) redirect(back("contacto-invalido"));
  return next;
}

export async function updateShiftItem(form: FormData) {
  const actor = await requireModule("turno");
  const type = field(form, "type");
  const id = field(form, "id");
  if ((type !== "pqrs" && type !== "oficina" && type !== "tareas" && type !== "cambios") || !canAccess(actor.role, type) || !uuid.test(id)) redirect(route("turno", "permiso"));
  const area = field(form, "areaTurno").slice(0, 40);
  const view = field(form, "vistaTurno") === "programados" ? "programados" : "pendientes";
  const context = new URLSearchParams({ vistaTurno: view, ...(area ? { areaTurno: area } : {}) });
  const back = (notice: string) => route("turno", notice) + "&" + context + "&item=" + id + "#gestion-turno";
  const state = field(form, "state");
  const note = field(form, "note");
  const contact = readContact(form, state, back);
  if ((!note && !state && contact === undefined) || note.length > 1200 || state && !allStates[type].includes(state) ||
    type === "pqrs" && ["Cerrado", "Resuelto"].includes(state) && !note) redirect(back("invalido"));
  const saved = await changeRecord(id, type, state, note, actor, undefined, managementSubmission(form, actor.id), contact, true);
  redirect(saved ? route("turno", "turno-guardado") + "&" + context : back("invalido"));
}

export async function markShiftNotice(form: FormData) {
  const actor = await requireModule("turno");
  const type = field(form, "type");
  const key = field(form, "key");
  const seen = field(form, "seen") === "1";
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(field(form, "page"))) || 1));
  if ((type !== "novedades" && type !== "oficina") || !canAccess(actor.role, type) || !key || key.length > 220 || /\p{Cc}/u.test(key)) {
    redirect(route("turno", "invalido"));
  }
  await saveShiftNotice(stableWorkId("aviso turno", actor.id, type, key), actor, type, key, seen);
  redirect(shiftNoticeUrl(type, !seen, page));
}

export async function moveTaskFromBoard(id: string, state: string, assignee?: string) {
  const actor = await requireModule("tareas");
  if (!uuid.test(id) || !allStates.tareas.includes(state) || assignee !== undefined && !isNamedTaskAssignee(assignee)) return false;
  const saved = await changeRecord(id, "tareas", state, "", actor, undefined, undefined, undefined, false, assignee);
  if (saved) refresh();
  return saved;
}

export async function openIdleCase(form: FormData) {
  const actor = await requireModule("pqrs");
  const key = field(form, "guide");
  if (!guideStorageKey.test(key)) redirect(route("alertas", "invalido"));
  const guide = await (demo ? logisticsGuideById(key) : findEffiTrackingGuide(key, "")).catch(() => undefined);
  if (guide === undefined) redirect(route("alertas", "failed"));
  if (!guide) redirect(route("alertas", "alerta-cambio"));
  const today = bogotaDate();
  const from = addDays(today, -maxIdleDays);
  const readings = await Promise.all([
    demo ? guide.shipped : lastCarrierMovement(key, from, today), idleLimits(),
    logisticsRecords(["pqrs"], { guideRefs: [key, guide.number] }),
  ]).catch(() => null);
  if (!readings) redirect(route("alertas", "failed"));
  const [last, limits, records] = readings;
  const existing = records.find(r => r.title === alertCaseTitles.actividad && isOpenManagement("pqrs", r.state));
  const caseUrl = (id: string) => route("pqrs") + "&caso=" + id + "#caso-" + id;
  if (existing) redirect(caseUrl(existing.id));
  const alert = idleAlert(guide, last, from, today, limits.get(carrierName(guide)) ?? defaultIdleDays);
  if (!alert || linkedAlertCase(indexAlertCases(records, alertCaseTitles.actividad), guide,
    alert.atLeast ? guide.shipped || guide.created.slice(0, 10) : alert.last)?.resolved) redirect(route("alertas", "alerta-cambio"));
  const previous = records.find(r => r.title === alertCaseTitles.actividad);
  const id = stableWorkId("sin movimiento", key, previous?.id || "");
  const at = new Date().toISOString();
  await saveRecord({ id, type: "pqrs", guide: key, title: alertCaseTitles.actividad, state: "Abierto", assigned: actor.id,
    detail: [guide.number, carrierName(guide), guide.city, (alert.atLeast ? "Al menos " : "") + alert.days + " días sin movimiento al " + today].join(" · "),
    due: "", priority: "Alta", review: "", value: 0, author: actor.name, at, updated: at }, actor);
  redirect(caseUrl(id));
}

export async function refreshEffiReturns(form: FormData) {
  await requireModule("devoluciones");
  const today = bogotaDate();
  const period = effiPeriod(today, field(form, "periodo"), today.slice(0, 7));
  let notice = "tasa-no-disponible";
  if (!demo) {
    try {
      await refreshReturnSnapshot(database(), period);
      notice = "tasa-actualizada";
    } catch {
      // Keep the last successful snapshot available to the returns view.
    }
  }
  const query = new URLSearchParams({ modulo: "devoluciones", aviso: notice, periodo: period.month });
  const reason = field(form, "motivo");
  if (isReturnReason(reason) || reason === unclassifiedReturn) query.set("motivo", reason);
  for (const key of ["desde", "hasta"]) {
    const value = field(form, key);
    if (validDate(value)) query.set(key, value);
  }
  redirect("/?" + query + "#effi-consulta");
}

export async function configurePickupRule(form: FormData) {
  const actor = await requireModule("administracion");
  const saved = await savePickupRule(field(form, "carrier"), { days: Number(field(form,"days")), cutoff: field(form,"cutoff") }, actor.id).catch(() => false);
  redirect(route("alertas", saved ? "umbral-guardado" : "umbral-error") + "&bandeja=recogidas");
}

export async function configureIdleLimit(form: FormData) {
  const actor = await requireModule("administracion");
  const saved = await saveIdleLimit(field(form, "carrier"), Number(field(form, "days")), actor.id, bogotaDate()).catch(() => false);
  redirect(route("alertas", saved ? "umbral-guardado" : "umbral-error"));
}

export async function toggleDestinationCarrier(form: FormData) {
  const actor = await requireModule("destinos");
  if (actor.role !== "administrador") redirect(route("inicio", "permiso"));
  const carrier = field(form, "carrier");
  const setting = field(form, "enabled");
  if (!["yes", "no"].includes(setting) || !(await availableDestinationCarriers()).includes(carrier)) redirect(route("destinos", "invalido"));
  const enabled = setting === "yes";
  const saved = await (async () => {
    if (enabled) await warmDestinationCarrier(carrier);
    return saveDestinationCarrier(carrier, enabled, actor.id);
  })().catch(() => false);
  redirect(route("destinos", saved ? (enabled ? "transportadora-habilitada" : "transportadora-deshabilitada") : "transportadora-error"));
}

export async function switchDemoRole(form: FormData) {
  const role = field(form, "role");
  if (demo && Object.hasOwn(roles, role)) {
    (await cookies()).set("nomada-demo-role", role, { httpOnly: true, sameSite: "lax", path: "/" });
  }
  redirect("/");
}

export async function saveLogisticsPassword(surface: "perfil" | "administracion", form: FormData) {
  const admin = await requireModule("administracion");
  const module = surface === "perfil" ? "perfil" : "administracion";
  const destination = (notice: string) => route(module, notice) + "#cambiar-clave";
  if (demo) redirect(destination("clave-demo"));
  const target = module === "perfil" ? admin.id : field(form, "usuario").toLowerCase();
  const current = form.get("actual");
  const next = form.get("nueva");
  const confirmation = form.get("confirmacion");
  if (!uuid.test(target)) redirect(destination("clave-usuario"));
  if (typeof current !== "string" || !current || current.length > 1024) redirect(destination("clave-actual"));
  if (typeof next !== "string" || !next || Buffer.byteLength(next, "utf8") > 72) redirect(destination("clave-politica"));
  if (next !== confirmation) redirect(destination("clave-confirmacion"));
  const status = await changeLogisticsPassword(admin.id, target, current, next).catch(() => "clave-error" as const);
  if (status === "clave-guardada" && target === admin.id) {
    await (await authActions())?.signOut();
    redirect("/login?aviso=clave-guardada");
  }
  redirect(destination(status));
}

export async function saveProfileName(form: FormData) {
  const profile = await requireModule("perfil");
  const input = form.get("name");
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > profileNameMaxLength || /\p{Cc}/u.test(name)) redirect(route("perfil", "nombre-invalido"));

  if (demo) {
    (await cookies()).set("nomada-demo-name-" + profile.role, name, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
  } else {
    const saved = await database().query("update logistica.users set name=$1 where id=$2 and active", [name, profile.id]);
    if (!saved.rowCount) redirect("/login");
  }
  revalidatePath("/");
  redirect(route("perfil", "nombre"));
}

export async function saveProfileAvatar(form: FormData) {
  const profile = await requireModule("perfil");
  const avatar = readAvatar(form.get("avatar"));
  if (!avatar) redirect(route("perfil", "invalido"));
  if (demo) {
    (await cookies()).set("nomada-demo-avatar-" + profile.role, String(avatar), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 31536000 });
  } else {
    const saved = await database().query("update logistica.users set avatar_id=$1 where id=$2 and active", [avatar, profile.id]);
    if (!saved.rowCount) redirect("/login");
  }
  revalidatePath("/");
  redirect(route("perfil", "avatar"));
}

export async function createWorkRecord(form: FormData) {
  const type = field(form, "type") as RecordType;
  if (!types.includes(type)) redirect(route("inicio", "invalido"));
  const actor = await requireModule(type);
  const guide = field(form, "guide");
  const title = field(form, "title");
  const novelty = type === "pqrs" ? field(form, "effiNovelty") : "";
  if (novelty) redirect(route("novedades") + "&nuevaNovedad=1#detalle-novedad");
  const alert = field(form, "alerta");
  const alertTitle = type === "pqrs" && (alert === "vencidas" || alert === "recogidas") ? alertCaseTitles[alert] : "";
  const errorRoute = (notice: string) => {
    if (type === "tareas") return route(type, notice) + "&nuevo=1#nueva-tarea";
    if (type === "oficina") return route(type, notice) + "&" + new URLSearchParams({ vista: "gestiones", nuevo: "1", guia: guide.slice(0, 100),
      envio: field(form, "shipped").slice(0, 10), retiro: field(form, "retiro").slice(0, 100) }) + "#registrar-oficina";
    if (alertTitle) return route(type, notice) + "&" + new URLSearchParams({ nuevo: "1", guia: guide.slice(0, 100), alerta: alert }) + "#nuevo-caso";
    return route(type, notice) + (type === "pqrs" || type === "cambios" ? "&nuevo=1" : "");
  };
  if (type === "errores") redirect(errorRoute("error-desde-cambios"));
  if ((type === "destinos" || type === "mapa") && actor.role !== "administrador") redirect(route("inicio", "permiso"));
  const changeReason = type === "cambios" ? field(form, "reason") || changeReasons[0] : "";
  if (changeReason && !changeReasons.some((reason) => reason === changeReason)) redirect(errorRoute("invalido"));
  const detailLines = changeReason ? ["Motivo del cambio: " + changeReason] : [];
  for (const { name, label, maxLength, type: inputType } of workRecordFields[type] ?? []) {
    const value = field(form, name);
    if (!value) continue;
    if (value.length > maxLength || (inputType === "date" && !validDate(value))) redirect(errorRoute("invalido"));
    detailLines.push(label + ": " + value);
  }
  const note = field(form, "detail");
  if (note) detailLines.push(note);
  const detail = detailLines.join("\n");
  const due = field(form, "due");
  const priority = field(form, "priority");
  const review = type === "tareas" ? actor.role === "administrador" ? field(form, "area") || "Bodega" : "Bodega" : field(form, "review");
  const requestedAssignee = field(form, "assigned");
  const assigned = type === "oficina" || alertTitle || actor.role === "bodega" && type === "tareas" && !isNamedTaskAssignee(requestedAssignee)
    ? actor.id : requestedAssignee;
  const state = field(form, "state") || allStates[type][0];
  if (type === "destinos" && !(await enabledDestinationCarriers()).includes(detail)) redirect(errorRoute("transportadora-no-disponible"));
  if (type === "destinos" && detail === "Coordinadora" && state !== "Con recaudo") redirect(errorRoute("coordinadora-recaudo"));
  if (!title || title.length > 130 || detail.length > 2400 || guide.length > 100 || review.length > 120 || assigned.length > 100 ||
    (due && !validDate(due)) || !allStates[type].includes(state) ||
    (priority && !workPriorities.some((option) => option === priority)) ||
    ((type === "oficina" || alertTitle) && !guide) ||
    (type === "destinos" && (!due || !review || !detail))) redirect(errorRoute("invalido"));
  if (type === "tareas" && (!isTaskArea(review) || actor.role !== "bodega" && !isNamedTaskAssignee(assigned))) {
    redirect(errorRoute("invalido"));
  }
  const file = form.get("evidence");
  let evidence;
  if (file instanceof File && file.size) {
    if (!["pqrs", "oficina", "cambios", "tareas"].includes(type)) redirect(errorRoute("archivo"));
    evidence = await prepareEvidence(file);
    if (!evidence) redirect(errorRoute("archivo"));
  }
  const now = new Date().toISOString();
  const existingAlerts = alertTitle ? await logisticsRecords(["pqrs"], { guideRefs: [guide] }) : [];
  const previousAlert = existingAlerts.find((record) => record.title === alertTitle);
  if (previousAlert && isOpenManagement("pqrs", previousAlert.state)) redirect(route("pqrs") + "&caso=" + previousAlert.id + "#caso-" + previousAlert.id);
  const id = alertTitle ? stableWorkId(alertTitle, guide, previousAlert?.id ?? "") : randomUUID();
  const record: WorkRecord = { id, type, title: alertTitle || title, state, guide, detail, due, priority, review, assigned, author: actor.name, at: now, updated: now, value: 0 };
  await saveRecord(record, actor, evidence, changeReason);
  if (type === "tareas") redirect(route(type, "guardado") + "&tarea=" + id + "#tarea-" + id);
  if (type === "oficina") redirect("/?" + new URLSearchParams({ modulo: "oficina",
    vistaOficina: isOpenManagement("oficina", state) ? "mias" : "finalizadas", retiro: guide, gestion: id, aviso: "guardado" }) + "#detalle-oficina");
  if (alertTitle) redirect(route(type, "guardado") + "&caso=" + record.id + "#caso-" + record.id);
  redirect(route(type, changeReason === warehouseErrorReason ? "cambio-error-guardado" : "guardado"));
}

export async function updateWorkRecord(form: FormData) {
  const type = field(form, "type") as RecordType;
  if (!types.includes(type)) redirect(route("inicio", "invalido"));
  const actor = await requireModule(type);
  if ((type === "errores" && !canManagePackingErrors(actor.role)) ||
    ((type === "destinos" || type === "mapa") && actor.role !== "administrador")) redirect(route("inicio", "permiso"));
  const id = field(form, "id");
  const state = field(form, "state");
  const note = field(form, "note");
  const pqrsUrl = (notice: string) => {
    const query = new URLSearchParams({ modulo: "pqrs", aviso: notice });
    const view = field(form, "vista");
    const search = field(form, "buscar").slice(0, 120);
    if (uuid.test(id)) query.set("caso", id);
    if (["mios", "cerrados", "todos"].includes(view)) query.set("vista", view);
    if (search) query.set("buscar", search);
    return "/?" + query + (uuid.test(id) ? "#caso-" + id : "#listado-casos");
  };
  const contact = type === "pqrs" ? readContact(form, state, pqrsUrl) : undefined;
  const closeNeedsNote = type === "pqrs" && (state === "Cerrado" || state === "Resuelto");
  const taskNote = type === "tareas" && !state && Boolean(note);
  if (!uuid.test(id) || (!taskNote && !allStates[type].includes(state)) || note.length > 1200 || (closeNeedsNote && !note)) {
    redirect(type === "pqrs" ? pqrsUrl("invalido") : route(type, "invalido") + (type === "oficina" ? "&vista=gestiones" : ""));
  }
  const saved = await changeRecord(id, type, state, note, actor, undefined, managementSubmission(form, actor.id), contact);
  if (type === "pqrs") {
    if (saved) revalidatePath("/");
    redirect(pqrsUrl(saved ? "guardado" : "invalido"));
  }
  if (type === "tareas") redirect(route(type, saved ? taskNote ? "tarea-nota" : "tarea-movida" : "tarea-no-disponible") + "&tarea=" + id + "#tarea-" + id);
  if (type === "oficina") {
    if (saved && !isOpenManagement("oficina", state)) redirect(route(type, "guardado") + "&vistaOficina=finalizadas#mis-casos-oficina");
    redirect(route(type, saved ? "guardado" : "invalido") + "&vista=gestiones&registro=" + id + "#registro-" + id);
  }
  if (type === "cambios") {
    const module = field(form, "vistaCambios") === "devoluciones" && canAccess(actor.role, "devoluciones") ? "devoluciones" : "cambios";
    const query = new URLSearchParams({ modulo: module, aviso: saved ? "guardado" : "invalido", registro: id });
    if (module === "devoluciones") copyReturnFilters(form, query);
    const filter = field(form, "estadoCambio");
    if (workflow.cambios.some((option) => option === filter)) query.set("estadoCambio", filter);
    redirect("/?" + query + "#bandeja-cambios");
  }
  redirect(route(type, saved ? "guardado" : "invalido"));
}

export async function takePqrsCase(form: FormData) {
  const actor = await requireModule("pqrs");
  const id = field(form, "id");
  if (!uuid.test(id)) redirect(route("pqrs", "invalido"));
  const taken = await claimManagement(id, "pqrs", actor, true);
  const view = field(form, "vista");
  const search = field(form, "buscar").slice(0, 120);
  const query = new URLSearchParams({ modulo: "pqrs", caso: id, aviso: taken ? "pqrs-tomado" : "pqrs-no-disponible" });
  if (taken || ["mios", "cerrados", "todos"].includes(view)) query.set("vista", taken ? "mios" : view);
  if (!taken && search) query.set("buscar", search);
  redirect("/?" + query + "#caso-" + id);
}

function copyReturnFilters(form: FormData, query: URLSearchParams) {
  const month = field(form, "periodo");
  if (/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) query.set("periodo", month);
  const filter = field(form, "motivo");
  if (isReturnReason(filter) || filter === unclassifiedReturn) query.set("motivo", filter);
}

export async function registerReturnReason(form: FormData) {
  const actor = await requireModule("devoluciones");
  const guide = field(form, "guia");
  const reason = field(form, "reason");
  const query = new URLSearchParams({ modulo: "devoluciones" });
  copyReturnFilters(form, query);
  if (!guideStorageKey.test(guide) || (!isReturnReason(reason) && reason !== unclassifiedReturn)) {
    redirect("/?" + query + "&aviso=invalido#listado-guias");
  }
  const saved = await saveReturnReason(guide, reason, actor);
  query.set("guia", guide);
  query.set("aviso", saved ? "motivo-devolucion-guardado" : "invalido");
  redirect("/?" + query + "#expediente-guia");
}

export async function registerPendingDispatchReason(form: FormData) {
  const actor = await requireModule("guias");
  const guide = field(form, "guia");
  const reason = field(form, "reason").replace(/\r\n?/g, "\n");
  const query = new URLSearchParams({ modulo: "guias" });
  for (const key of ["estado", "buscar", "fecha", "transportadora", "ciudad", "excluir", "estadoGuia", "pagina"]) {
    const value = field(form, key);
    if (value && value.length <= 120) query.set(key, value);
  }
  const validGuide = guideStorageKey.test(guide);
  const detail = validGuide && form.get("detail") === "1";
  if (detail) query.set("guia", guide);
  const back = (notice: string) => "/?" + query + "&aviso=" + notice + (detail ? "#expediente-guia" : "#listado-guias");
  if (!validGuide || !reason || reason.length > pendingDispatchReasonLimit || /\p{Cc}/u.test(reason.replace(/[\n\t]/g, ""))) redirect(back("invalido"));
  const today = bogotaDate();
  const live = demo ? null : await findEffiTrackingGuide(guide, "").catch(() => null);
  if (live && !isPriorPendingDispatch(live, today)) redirect(back("guia-ya-despachada"));
  const saved = await savePendingDispatchReason(guide, reason, actor, today);
  redirect(back(saved ? "motivo-pendiente-guardado" : "guia-ya-despachada"));
}

export async function addOfficeObservation(form: FormData) {
  const actor = await requireModule("oficina");
  const key = field(form, "retiro");
  const page = field(form, "paginaOficina");
  const recordId = field(form, "gestion");
  const personal = field(form, "vistaOficina") === "mias";
  const search = field(form, "buscarCaso").slice(0, 120);
  const wasClosed = field(form, "vistaOficina") === "finalizadas";
  const eventId = managementSubmission(form, actor.id);
  if (!key || key.length > 100 || /\p{Cc}/u.test(key)) redirect(route("oficina", "invalido"));
  const back = (notice: string, mine = personal, id = recordId, closed = wasClosed) => {
    const query = new URLSearchParams({ modulo: "oficina", retiro: key, aviso: notice });
    if (closed || mine) query.set("vistaOficina", closed ? "finalizadas" : "mias");
    if (uuid.test(id)) query.set("gestion", id);
    if ((mine || closed) && search && (!closed || wasClosed)) query.set("buscarCaso", search);
    if (!mine && /^\d{1,4}$/.test(page)) query.set("paginaOficina", page);
    if (!mine && !closed) for (const key of officeFilterFields) {
      const value = field(form, key).slice(0, 120);
      if (value) query.set(key, value);
    }
    return "/?" + query + "#detalle-oficina";
  };
  const taking = field(form, "tomar") === "1";
  const { state, note, evidence, contact } = await managementUpdateFields(form, "oficina", back, taking);
  const update = async (record: WorkRecord) => {
    if ((taking || !record.assigned) && !await claimManagement(record.id, "oficina", actor)) redirect(back("gestion-ocupada"));
    if (record.assigned && record.assigned !== actor.id && actor.role !== "administrador") redirect(back("gestion-ocupada"));
    const saved = taking || await changeRecord(record.id, "oficina", state, note, actor, evidence, eventId, contact);
    redirect(back(saved ? "observacion-oficina-guardada" : "observacion-oficina-invalida",
      saved && (!record.assigned || record.assigned === actor.id) || personal || wasClosed, record.id,
      !isOpenManagement("oficina", saved && !taking && state ? state : record.state)));
  };
  if (recordId && !uuid.test(recordId)) redirect(back("observacion-oficina-invalida"));
  const [direct] = await logisticsRecords(["oficina"], { guideRefs: [key], recordId: recordId || undefined });
  if (direct) await update(direct);
  if (recordId) redirect(back("observacion-oficina-invalida"));
  if (!guideStorageKey.test(key)) redirect(back("observacion-oficina-invalida"));
  const snapshot = await logisticsGuideById(key);
  const live = !demo && snapshot?.state !== "9" ? await findEffiTrackingGuide(key, "").catch(() => null) : null;
  const guide = live ?? snapshot;
  if (!guide) redirect(back("observacion-oficina-invalida"));
  const [existing] = await logisticsRecords(["oficina"], { guideRefs: [guide.id, guide.number] });
  if (!existing && (!guide.active || guide.state !== "9")) redirect(back("observacion-oficina-invalida"));
  if (existing) await update(existing);
  const id = stableWorkId("oficina Effi", guide.id);
  const saved = await startManagement({ id, type: "oficina", title: "Retiro en oficina", guide: guide.id,
    state: state || workflow.oficina[0], detail: "" }, state || (taking ? workflow.oficina[0] : ""), note, actor, evidence, eventId, contact);
  redirect(back(saved ? "observacion-oficina-guardada" : "observacion-oficina-invalida", saved, saved ? id : "", !isOpenManagement("oficina", state)));
}

async function managementUpdateFields(form: FormData, type: "pqrs" | "oficina", destination: (notice: string) => string, allowEmpty = false) {
  const state = field(form, "state");
  const note = field(form, "note");
  const file = form.get("evidence");
  const uploaded = file instanceof File && file.size > 0;
  const contact = readContact(form, state, destination);
  if ((state && !allStates[type].includes(state)) || note.length > 1200 || (!allowEmpty && !state && !note && !uploaded && contact === undefined) ||
    (type === "pqrs" && (state === "Resuelto" || state === "Cerrado") && !note)) redirect(destination("gestion-invalida"));
  const evidence = uploaded ? await prepareEvidence(file) : undefined;
  if (uploaded && !evidence) redirect(destination("gestion-archivo"));
  return { state, note, evidence: evidence ?? undefined, contact };
}

export async function updateNoveltyManagement(form: FormData) {
  const actor = await requireModule("novedades");
  if (!canAccess(actor.role, "pqrs")) redirect(route("inicio", "permiso"));
  const caseId = field(form, "novedadCaso");
  const taking = field(form, "tomar") === "1";
  const manual = field(form, "manual") === "1";
  const view = field(form, "vistaNovedad");
  const context = view === "mios" || view === "finalizadas" ? view : "sintomar";
  const search = field(form, "buscarCaso").slice(0, 120);
  const quick = field(form, "rapido") === "1";
  const eventId = managementSubmission(form, actor.id);
  const caseUrl = (id: string, notice: string, state: string) => "/?" + new URLSearchParams({
    modulo: "novedades", vistaNovedad: isOpenManagement("pqrs", state) ? "mios" : "finalizadas", ...(!quick ? { novedadCaso: id } : {}), aviso: notice,
    ...(search && (isOpenManagement("pqrs", state) || view === "finalizadas") ? { buscarCaso: search } : {}),
  }) + (quick ? "#effi-consulta" : "#detalle-novedad");
  const updateCase = async (record: WorkRecord, destination: (notice: string, state: string) => string) => {
    const back = (notice: string) => destination(notice, record.state);
    const { state, note, evidence, contact } = await managementUpdateFields(form, "pqrs", back, taking);
    if ((taking || !record.assigned) && !await claimManagement(record.id, "pqrs", actor)) redirect(back("gestion-ocupada"));
    if (record.assigned && record.assigned !== actor.id && actor.role !== "administrador") redirect(back("gestion-ocupada"));
    const saved = taking || await changeRecord(record.id, "pqrs", state, note, actor, evidence, eventId, contact);
    redirect(destination(saved ? "gestion-guardada" : "gestion-invalida", saved && !taking && state ? state : record.state));
  };
  if (caseId) {
    if (!uuid.test(caseId)) redirect(route("novedades", "invalido"));
    const [record] = await logisticsRecords(["pqrs"], { recordId: caseId });
    if (!record || !isNoveltyCase(record)) redirect(route("novedades", "invalido"));
    await updateCase(record, (notice, state) => caseUrl(caseId, notice, state));
  }
  if (manual) {
    const title = field(form, "title");
    const guide = field(form, "novedadGuia");
    const back = (notice: string) => "/?" + new URLSearchParams({ modulo: "novedades", nuevaNovedad: "1", vistaNovedad: context, aviso: notice }) + "#detalle-novedad";
    if (!title || title.length > 130 || !guide || guide.length > 100 || /\p{Cc}/u.test(title + guide)) redirect(back("gestion-invalida"));
    const { state, note, evidence, contact } = await managementUpdateFields(form, "pqrs", back, true);
    const id = stableWorkId("novedad manual", eventId);
    const saved = await startManagement({ id, type: "pqrs", guide, title, state: state || "Abierto", detail: manualNoveltyMarker }, state, note, actor, evidence, eventId, contact);
    redirect(saved ? caseUrl(id, "gestion-guardada", state) : back("gestion-invalida"));
  }
  const guide = field(form, "novedadGuia");
  const key = field(form, "novedad");
  if (!guide || guide.length > 100 || !key || key.length > 100 || /\p{Cc}/u.test(guide + key)) redirect(route("novedades", "invalido"));
  const rawPage = Number(field(form, "paginaEffi"));
  const page = Number.isInteger(rawPage) && rawPage > 0 && rawPage <= 1000 ? rawPage : 1;
  const back = (notice: string) => "/?" + new URLSearchParams({ modulo: "novedades",
    ...(!quick ? { novedad: key, novedadGuia: guide } : {}), vistaNovedad: context,
    paginaEffi: quick && /^\d{1,4}$/.test(field(form, "paginaLista")) ? field(form, "paginaLista") : String(page),
    ...(search ? { buscarCaso: search } : {}), aviso: notice }) + (quick ? "#effi-consulta" : "#detalle-novedad");
  const records = await logisticsRecords(["pqrs"], { guideRefs: [guide] });
  const existing = linkedNoveltyCases(records).get(guide + ":" + key);
  if (existing) await updateCase(existing, (notice, state) => notice === "gestion-guardada" && (!existing.assigned || existing.assigned === actor.id) ? caseUrl(existing.id, notice, state) : back(notice));
  const { state, note, evidence, contact } = await managementUpdateFields(form, "pqrs", back, taking);
  const report = demo ? (await reportedNovelties(bogotaDate(), page).catch(() => null))?.rows.find((row) => row.key === key && row.number === guide) :
    await effiNoveltyByKey(key, guide).catch(() => null);
  if (!report) redirect(back("gestion-invalida"));
  const id = stableWorkId("novedad Effi", guide, key);
  const saved = await startManagement({ id, type: "pqrs", guide,
    title: report.reason?.slice(0, 130) || "Novedad de transportadora", state: state || "Abierto", detail: noveltySourceLabel + key },
    state || (taking ? "Abierto" : ""), note, actor, evidence, eventId, contact);
  redirect(saved ? caseUrl(id, "gestion-guardada", state) : back("gestion-ocupada"));
}

export async function editTask(form: FormData) {
  const actor = await requireModule("tareas");
  const id = field(form, "id").toLowerCase();
  if (!uuid.test(id)) redirect(route("tareas", "tarea-no-disponible"));
  const reopen = (notice: string) => route("tareas", notice) + "&editar=" + id + "#tarea-" + id;
  const title = field(form, "title");
  const detail = field(form, "detail");
  const due = field(form, "due");
  const priority = field(form, "priority");
  const assigned = actor.role === "bodega" ? actor.id : field(form, "assigned");
  const review = field(form, "area");
  if (!title || title.length > 130 || detail.length > 2400 || assigned.length > 100 ||
    (due && !validDate(due)) || (priority && !workPriorities.some((option) => option === priority)) ||
    (actor.role === "administrador" && !isTaskArea(review))) {
    redirect(reopen("invalido"));
  }
  const file = form.get("evidence");
  const evidence = file instanceof File && file.size ? await prepareEvidence(file) : undefined;
  if (file instanceof File && file.size && !evidence) redirect(reopen("archivo"));
  const saved = await saveTaskDetails(id, { title, detail, due, priority, assigned, review }, actor, evidence ?? undefined);
  redirect(route("tareas", saved ? "tarea-editada" : "tarea-no-disponible") + "&tarea=" + id + "#tarea-" + id);
}

export async function deleteTask(form: FormData) {
  const actor = await requireModule("tareas");
  const id = field(form, "id").toLowerCase();
  if (!uuid.test(id) || form.get("confirm") !== "yes") redirect(route("tareas", "tarea-no-disponible"));
  const removed = await removeWorkRecord(id, "tareas", actor);
  const stage = field(form, "etapa");
  redirect(route("tareas", removed ? "tarea-eliminada" : "tarea-no-disponible") +
    (allStates.tareas.includes(stage) ? "&" + new URLSearchParams({ etapa: stage }) : "") + "#tablero-tareas");
}

export async function deleteManagedRecord(form: FormData) {
  const type = field(form, "type");
  if (type !== "pqrs" && type !== "oficina") redirect(route("inicio", "invalido"));
  const actor = await requireModule(type);
  if (actor.role !== "administrador") redirect(route("inicio", "permiso"));
  const id = field(form, "id").toLowerCase();
  const removed = uuid.test(id) && form.get("confirm") === "yes" && await removeWorkRecord(id, type, actor);
  revalidatePath("/");
  redirect(route(type, removed ? type === "pqrs" ? "pqrs-eliminado" : "oficina-eliminada" : "invalido") + (type === "oficina" ? "&vista=gestiones" : ""));
}

function stockQuantity(input: string, minimum: number) {
  const value = Number(input);
  return input && Number.isFinite(value) && value >= minimum && value <= 1e7 &&
    Math.abs(value * 100 - Math.round(value * 100)) <= 0.000001 ? Math.round(value * 100) / 100 : null;
}

export async function updateWarehouseZone(form: FormData) {
  const actor = await requireModule("mapa");
  if (actor.role !== "administrador") redirect(route("inicio", "permiso"));
  const id = field(form, "zone");
  if (!(await warehouseLayout()).some((zone) => zone.id === id)) redirect(route("mapa", "invalido"));
  const destination = (notice: string) => route("mapa", notice) + "&zona=" + encodeURIComponent(id) + "#plano-bodega";
  const name = field(form, "name");
  const products = field(form, "products");
  if (!name || name.length > warehouseZoneNameLimit || /\p{Cc}/u.test(name) || products.length > warehouseProductsLimit) {
    redirect(destination("invalido"));
  }
  const lines = products.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.some((line) => line.length > 130 || /\p{Cc}/u.test(line))) redirect(destination("invalido"));
  await saveWarehouseZone(id, name, lines.join("\n"), actor);
  redirect(destination("zona-guardada"));
}

export async function registerStockItem(form: FormData) {
  const actor = await requireModule("insumos");
  const name = field(form, "name");
  const unit = field(form, "unit");
  const quantity = stockQuantity(field(form, "quantity"), 0);
  const minimum = stockQuantity(field(form, "minimum"), 0);
  if (!name || name.length > 100 || !unit || unit.length > 40 || /\p{Cc}/u.test(name + unit) ||
    quantity === null || minimum === null) redirect(route("insumos", "invalido") + "&operacion=crear");

  const created = await createStockItem({ id: randomUUID(), name, unit, quantity, minimum }, actor);
  redirect(created ? route("insumos", "insumo-creado") : route("insumos", "insumo-existe") + "&operacion=crear");
}

export async function stockMovement(form: FormData) {
  const actor = await requireModule("insumos");
  const id = field(form, "id");
  const movement = field(form, "movement");
  const quantity = stockQuantity(field(form, "quantity"), 0.01);
  const validMovement = movement === "Ingreso" || movement === "Egreso";
  const reason = validMovement ? resolveStockReason(movement, field(form, "reason"), field(form, "reasonDetail")) : "";
  const selected = uuid.test(id);
  const operation = movement === "Egreso" ? "egreso" : movement === "Ingreso" ? "ingreso" : "";
  const retry = operation ? "&operacion=" + operation + (selected ? "&insumo=" + id : "") : "";
  if (!selected || !validMovement || quantity === null || !reason) {
    redirect(route("insumos", "invalido") + retry);
  }
  const saved = await saveStock(id, movement, quantity, reason, actor);
  if (!saved) redirect(route("insumos", "saldo") + retry);
  redirect(route("insumos", movement === "Egreso" ? "egreso-registrado" : "ingreso-registrado"));
}

export async function updateStockItem(form: FormData) {
  const actor = await requireModule("insumos");
  const id = field(form, "id");
  const name = field(form, "name");
  const unit = field(form, "unit");
  if (!uuid.test(id)) redirect(route("insumos", "insumo-no-disponible"));
  const retry = "&operacion=editar&insumo=" + id;
  if (!name || name.length > 100 || !unit || unit.length > 40 || /\p{Cc}/u.test(name + unit)) redirect(route("insumos", "invalido") + retry);
  const result = await editStockItem(id, name, unit, actor);
  redirect(result === "saved" ? route("insumos", "insumo-editado") : result === "duplicate" ?
    route("insumos", "insumo-nombre-existe") + retry : route("insumos", "insumo-no-disponible"));
}

export async function deleteStockItem(form: FormData) {
  const actor = await requireModule("insumos");
  const id = field(form, "id");
  const name = field(form, "name");
  const unit = field(form, "unit");
  const balance = field(form, "balance");
  if (!uuid.test(id) || !name || name.length > 100 || !unit || unit.length > 40 || !/^\d{1,10}(?:\.\d{1,2})?$/.test(balance) || form.get("confirm") !== "yes") {
    redirect(route("insumos", "invalido"));
  }
  const removed = await removeStockItem(id, name, unit, balance, actor);
  redirect(route("insumos", removed ? "insumo-eliminado" : "insumo-no-disponible"));
}

export async function saveLogisticsUser(form: FormData) {
  const actor = await requireModule("administracion");
  const id = field(form, "id");
  const name = field(form, "name");
  const access = logisticsRoleSelection(form.get("role"), form.getAll("extraRoles"));
  const active = form.has("active");
  if (demo || !uuid.test(id) || !name || name.length > profileNameMaxLength || /\p{Cc}/u.test(name) || !access ||
    (id.toLowerCase() === actor.id.toLowerCase() && (!active || access.role !== "administrador" && !access.extraRoles.includes("administrador")))) {
    redirect(route("administracion", "invalido"));
  }
  const saved = await changeUser(id, name, access, active, actor).catch((error: unknown) => {
    if (isForeignKeyViolation(error)) return false;
    throw error;
  });
  redirect(route("administracion", saved ? "guardado" : "invalido"));
}

export async function switchLogisticsRole(form: FormData) {
  const profile = await requireModule("perfil");
  const role = form.get("role");
  if (demo || !isLogisticsRole(role) || !profile.assignedRoles?.includes(role)) redirect(route("perfil", "permiso"));
  (await cookies()).set(logisticsRoleCookie, profile.id + ":" + role, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  redirect(route("perfil"));
}

export async function createLogisticsUser(form: FormData) {
  const actor = await requireModule("administracion");
  const destination = (notice: string) => route("administracion", notice) + "#crear-usuario";
  if (demo) redirect(destination("usuario-demo"));
  const email = field(form, "email").toLowerCase();
  const name = field(form, "name");
  const access = logisticsRoleSelection(form.get("role"), form.getAll("extraRoles"));
  const password = form.get("password");
  const avatar = readAvatar(form.get("avatar"));
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name ||
    name.length > profileNameMaxLength || /\p{Cc}/u.test(name) || !access || !avatar ||
    typeof password !== "string" || !password.trim() || Buffer.byteLength(password, "utf8") > 72) {
    redirect(destination("usuario-validacion"));
  }
  const notice = await createLogisticsAccount(actor.id, { email, name, ...access, password, avatar })
    .catch(() => {
      console.warn("No se pudo completar el alta de un usuario del portal");
      return "usuario-error" as const;
    });
  if (notice === "usuario-creado") revalidatePath("/");
  redirect(destination(notice));
}

export async function resyncLogistics(form: FormData) {
  const actor = await requireModule("administracion");
  const source = field(form, "source") as SourceId;
  if (demo || !sourceIds.includes(source)) redirect(route("administracion", "invalido"));
  const result = await syncLogistics(source, actor.id);
  if (source === "effi") {
    updateTag(effiDispatchCacheTag);
    updateTag(effiNoveltyCacheTag);
    if (result === "ok") updateTag(effiTrackingCacheTag);
  }
  redirect(route("administracion", result === "ok" ? "guardado" : result));
}

export type HeaderSyncState = "idle" | "ok" | "busy" | "failed" | "unavailable";

export async function syncSourceFromHeader(source: SourceId, _previous: HeaderSyncState): Promise<HeaderSyncState> {
  const actor = await logisticsProfile();
  if (!actor || demo || !sourceIds.includes(source) || !canSyncLogisticsSource(actor.role, source)) return "unavailable";
  const result = await syncLogistics(source, actor.id).catch(() => "failed" as const);
  if (source === "effi") {
    updateTag(effiDispatchCacheTag);
    updateTag(effiNoveltyCacheTag);
    if (result === "ok") updateTag(effiTrackingCacheTag);
  }
  if (source === "effi" || result !== "busy") refresh();
  return result;
}
