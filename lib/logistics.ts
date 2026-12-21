export const roles = {
  administrador: "Administrador",
  bodega: "Encargado de Bodega",
  pqrs: "Asesor de Movimientos trans",
  recuperacion: "Asesor de Recuperación",
} as const;
export type LogisticsRole = keyof typeof roles;
export type LogisticsProfile = {
  id: string; name: string; role: LogisticsRole; active: boolean; avatar_id?: number | null; email?: string;
  self_managed?: boolean;
  extra_roles?: LogisticsRole[]; assignedRoles?: LogisticsRole[];
};
export const profileNameMaxLength = 100;

export const isLogisticsRole = (value: unknown): value is LogisticsRole => typeof value === "string" && Object.hasOwn(roles, value);

export function logisticsRoleSelection(role: unknown, extras: unknown[]) {
  if (!isLogisticsRole(role) || !extras.every(isLogisticsRole)) return null;
  return { role, extraRoles: [...new Set(extras)].filter((extra) => extra !== role) };
}

export const logisticsRoleCookie = "nomada-active-role";

export function withActiveLogisticsRole(profile: LogisticsProfile, choice?: string): LogisticsProfile {
  const assignedRoles = [profile.role, ...new Set((profile.extra_roles ?? []).filter((role) => isLogisticsRole(role) && role !== profile.role))];
  const [account, requested] = (choice ?? "").split(":");
  return { ...profile, assignedRoles,
    role: account === profile.id && isLogisticsRole(requested) && assignedRoles.includes(requested) ? requested : profile.role };
}

export const sections = {
  Inicio: ["inicio", "turno", "asistente"],
  Bodega: ["guias", "errores", "insumos", "calcas", "mapa", "tareas"],
  "Movimientos trans y logística": ["pqrs", "seguimiento", "novedades", "oficina", "cambios", "devoluciones", "alertas"],
  Recuperación: ["destinos"],
  Sistema: ["administracion"],
} as const;
export type Module = typeof sections[keyof typeof sections][number] | "perfil";
export const labels: Record<Module, string> = {
  turno: "Mi turno", inicio: "Inicio", asistente: "Logybot", guias: "Tablero de guías", errores: "Errores de empaque", insumos: "Insumos",
  mapa: "Mapa de bodega", calcas: "Conteo de calcas", tareas: "Tareas diarias", pqrs: "Movimientos trans", seguimiento: "Seguimiento de guías",
  novedades: "Novedades Effi", oficina: "Retiros en oficina", cambios: "Cambios de producto",
  alertas: "Alertas de guías",
  devoluciones: "Devoluciones", destinos: "Destinos contraentrega", administracion: "Administración", perfil: "Mi perfil",
};
const access: Record<Exclude<LogisticsRole, "administrador">, readonly Module[]> = {
  bodega: ["inicio", "guias", "errores", "insumos", "mapa", "tareas"],
  pqrs: ["inicio", "turno", "alertas", "destinos", "errores", "pqrs", "seguimiento", "novedades", "oficina", "cambios", "devoluciones"],
  recuperacion: ["inicio", "destinos"],
};
export const canAccess = (role: LogisticsRole, module: Module) =>
  module === "perfil" || module === "calcas" || (module === "asistente" && role !== "bodega") || role === "administrador" || access[role].includes(module);
export const canManageCalcas = (role: LogisticsRole) => role === "administrador" || role === "bodega";
export const canSyncLogisticsSource = (role: LogisticsRole, source: "effi" | "master") =>
  role === "administrador" || role === "pqrs" && source === "effi";
export const canManagePackingErrors = (role: LogisticsRole) => role === "administrador" || role === "pqrs";

export type Guide = {
  id: string; number: string; created: string; shipped: string; final: string;
  city: string; origin?: string; carrier: string; status: string; state: string; active: boolean; pending: boolean;
  relation: string; reference: string; remissionNumber?: string; returnNumber: string; officeSince?: string; expectedDelivery?: string; dispatchDate?: string; hasGuideNumber?: boolean;
  stateSince?: string; stateSinceEstimated?: boolean; dispatchRelation?: string;
  recipient?: { name: string; phone: string; secondPhone: string };
};
export type StockItem = { id: string; name: string; unit: string; quantity: number; minimum: number };

export function guideRemissionNumber(guide: Pick<Guide, "reference" | "remissionNumber">) {
  if (guide.remissionNumber !== undefined) return guide.remissionNumber;
  const reference = guide.reference.trim();
  const document = /^(?:nota de )?remisi[oó]n(?: de venta)?\s+(?:(\S+)\s+)?(\d+)$/i.exec(reference);
  if (document) return [document[1], document[2]].filter(Boolean).join("-");
  return /^RM-\d+$/i.test(reference) ? reference : "";
}
export type WorkRecord = {
  id: string; type: string; title: string; state: string; guide: string; detail: string;
  due: string; priority: string; assigned: string; value: number; review: string;
  author: string; at: string; updated: string; attachment?: boolean;
};
export type WorkRecordRow = Omit<WorkRecord, "at" | "updated"> & { at: Date | string; updated: Date | string };

export function canManageAssignedCase(profile: Pick<LogisticsProfile, "id" | "role">, record: Pick<WorkRecord, "type" | "assigned">) {
  return (record.type !== "pqrs" && record.type !== "oficina") ||
    profile.role === "administrador" || !record.assigned || record.assigned === profile.id;
}

export function workRecordFromRow(row: WorkRecordRow): WorkRecord {
  const { at, updated } = row;
  return { ...row, type: row.type === packingErrorRecordType ? "errores" : row.type,
    at: typeof at === "string" ? at : at.toISOString(), updated: typeof updated === "string" ? updated : updated.toISOString() };
}
export const workPriorities = ["Media", "Alta", "Baja"] as const;
export const taskAssignees = ["Joan", "Andrés"] as const;
export const isNamedTaskAssignee = (value: string) => taskAssignees.some((name) => name === value);
export const isWarehouseTaskAssignee = (task: Pick<WorkRecord, "assigned" | "review">) =>
  (!task.review || task.review === "Bodega") && isNamedTaskAssignee(task.assigned);
export const taskAreas = ["PQRS", "Recuperación", "Bodega"] as const;
export const taskAreaLabel = (area: string) => area === "PQRS" ? labels.pqrs : area;
export const isTaskArea = (value: string) => taskAreas.some((area) => area === value);
export type TaskDetails = Pick<WorkRecord, "title" | "detail" | "due" | "priority" | "assigned" | "review">;
export type Source = { at: string; error: boolean };
export type MasterKey = { at: string; rate: string; progress: string; goal: string; period: string; range: string };
export type LogisticsData = {
  guides: Guide[]; records: WorkRecord[]; stock: StockItem[]; effi: Source | null; master: MasterKey | null; masterSource: Source | null;
};

export const officeStages = ["Primer seguimiento", "Segundo seguimiento", "Tercer seguimiento", "Gestión finalizada"] as const;
export const officeStage = (state: string) => state === "Cerrado" ? officeStages[3] : state === "Pendiente" || state === "En gestión" ? officeStages[0] : state;

export function isOpenManagement(type: "pqrs" | "oficina", state: string) {
  return type === "oficina" ? officeStage(state) !== officeStages[3] : state !== "Resuelto" && state !== "Cerrado";
}

export function matchesCaseSearch(search: string, ...fields: string[]) {
  const normalized = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es-CO").trim();
  const key = normalized(search);
  return !key || fields.some((field) => normalized(field).includes(key));
}

export function isTaskOverdue(task: Pick<WorkRecord, "due" | "state">, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(task.due) && task.due < today &&
    task.state !== "Completada" && task.state !== "Cancelada";
}

export function taskCompletedAt(task: Pick<WorkRecord, "updated">, events: Pick<WorkRecord, "at" | "state">[]) {
  let completedAt = task.updated;
  for (const event of [...events].sort((a, b) => b.at.localeCompare(a.at))) {
    if (event.state && event.state !== "Completada") break;
    if (event.state === "Completada") completedAt = event.at;
  }
  return completedAt;
}

export function taskCompletionStaysOnBoard(due: string, completedOn: string, today: string) {
  return completedOn === today || /^\d{4}-\d{2}-\d{2}$/.test(due) && due >= today;
}

export function guidePhoneSearch(search: string) {
  if (!/^[+()\d .-]+$/.test(search)) return "";
  const digits = search.replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  return digits.length >= 7 ? digits : "";
}

export function guideRecipientMatches(search: string, recipient: Guide["recipient"]) {
  if (!search || !recipient) return false;
  const digits = guidePhoneSearch(search);
  if (digits) return [recipient.phone, recipient.secondPhone].some((phone) => phone.replace(/\D/g, "").includes(digits));
  return matchesCaseSearch(search, recipient.name);
}

export function guideStatusDuration(guide: Guide, today: string) {
  if (!guide.active || !guide.state || isLocalDispatch(guide.city)) return null;
  const known = guide.state === "1" ? guide.created : guide.state === "9" ? guide.officeSince
    : ["4", "5", "6", "7"].includes(guide.state) ? guide.final : "";
  const start = (known || guide.stateSince || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < "2000-01-01" || start > today) return null;
  const days = (Date.parse(today) - Date.parse(start)) / 86400000;
  return Number.isFinite(days) ? { days, minimum: !known && Boolean(guide.stateSinceEstimated) } : null;
}

export const workflow = {
  tareas: ["Pendiente", "En proceso", "Bloqueada", "Completada", "Cancelada"],
  pqrs: ["Abierto", "Asignado", "Esperando respuesta", "Resuelto", "Cerrado", "Reabierto"],
  errores: ["Detectado", "Confirmado", "Descartado", "Corregido"],
  oficina: officeStages,
  cambios: ["Pendiente", "Aprobado", "Negado"],
} as const;

export const warehouseErrorReason = "Error de bodega";
export const returnReasons = ["Rechazo en puerta", "Cliente ausente", "Dirección errada", "Producto equivocado", "Daño en tránsito", warehouseErrorReason, "Otro motivo"] as const;
export const unclassifiedReturn = "sin-clasificar";
export const returnReasonType = "devolucion:motivo";
export const pendingDispatchReasonType = "guia:motivo-pendiente";
export const pendingDispatchReasonLimit = 500;
export const isReturnReason = (value: string) => returnReasons.some((reason) => reason === value);
export const changeReasons = ["Otro motivo", ...returnReasons.filter((reason) => reason !== "Otro motivo")];
export const packingErrorRecordType = "error:cambio";
export const workRecordStorageType = (type: string) => type === "errores" ? packingErrorRecordType : type;

export function packingErrorFromChange(change: WorkRecord, reason: string, id: string): WorkRecord | null {
  if (change.type !== "cambios" || reason !== warehouseErrorReason) return null;
  return {
    id, type: packingErrorRecordType, title: change.title, state: workflow.errores[0], guide: change.guide,
    detail: "Generado a partir de un cambio de producto.", due: "", priority: "", assigned: change.id, value: 0,
    review: warehouseErrorReason, author: change.author, at: change.at, updated: change.updated,
  };
}

export function guideKey(company: string, branch: string, id: string) {
  if (!company || !branch || !id) throw new Error("La guía no tiene identidad completa");
  return [company, branch, id].join(":");
}

export const localDispatchPattern = "^(bogota|soacha)($|[^a-z])";
export const internalCarrierPattern = "(^|[^a-z0-9])nomada[^a-z0-9]*moto";
const localDestination = new RegExp(localDispatchPattern);
const internalCarrier = new RegExp(internalCarrierPattern);
const normalizeDispatchName = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

export const isInternalCarrier = (carrier: string) => internalCarrier.test(normalizeDispatchName(carrier));
export const internalDispatchedStatus = "despachado";

export function guideWithRecentStatus(guide: Guide, globalStatus?: string): Guide {
  if (!guide.active || (guide.state && guide.state !== "1") || !globalStatus?.trim()) return guide;
  const state = guideStatusCode(globalStatus);
  return state && state !== "1" ? { ...guide, state } : guide;
}

export function guideStatusCode(status: string) {
  const key = normalizeDispatchName(status);
  return Object.hasOwn(guideStatus, key) ? key :
    Object.keys(guideStatus).find((code) => normalizeDispatchName(guideStatus[code]) === key);
}

export function guideWithStatusDates(guide: Guide, snapshot: Guide | null, history: { state: string; date: string }[]) {
  const current = guideWithRecentStatus(guide, history[0]?.state);
  const previous = snapshot?.state === current.state ? snapshot : current.state === guide.state ? guide : null;
  const boundary = history.findIndex(({ state }) => state !== current.state);
  const start = boundary === 0 ? "" : (boundary < 0 ? history.at(-1) : history[boundary - 1])?.date ?? "";
  const previousDate = previous?.stateSince ?? "";
  const useHistory = Boolean(start) && (boundary > 0 || !previousDate || start < previousDate);
  return { ...current,
    stateSince: useHistory ? start : previousDate,
    stateSinceEstimated: useHistory ? boundary < 0 : previous?.stateSinceEstimated };
}

export function guideState(guide: Guide) {
  return guide.state || (isInternalCarrier(guide.carrier) ? internalDispatchedStatus : "");
}

export function isLocalDispatch(city: string) {
  return localDestination.test(normalizeDispatchName(city));
}

export function guideDispatchDate(guide: Guide) {
  return isLocalDispatch(guide.city) ? guide.shipped : guide.dispatchDate ?? "";
}

export function boardGuideDeparture(guide: Guide) {
  if (!guide.active) return "";
  return guide.dispatchDate || (guide.state !== "1" && guide.state ? guide.shipped : "");
}

export function isPendingDispatch(guide: Guide) {
  return guide.active && guide.hasGuideNumber !== false && Boolean(guide.number.trim() && guide.carrier.trim()) &&
    guide.state !== "4" &&
    !isInternalCarrier(guide.carrier) &&
    !guide.relation?.trim() && !guide.dispatchDate && !(isLocalDispatch(guide.city) && guide.shipped);
}

export function isPriorPendingDispatch(guide: Guide, today: string) {
  return isPendingDispatch(guide) && guide.created.slice(0, 10) < today;
}

export function guideCounts(guides: Guide[], date: string) {
  const active = guides.filter((guide) => guide.active);
  const pending = active.filter(isPendingDispatch);
  return {
    created: active.filter((guide) => guide.created.startsWith(date)).length,
    shipped: active.filter((guide) => guideDispatchDate(guide) === date).length,
    today: pending.filter((guide) => guide.created.startsWith(date)).length,
    backlog: pending.filter((guide) => guide.created.slice(0, 10) < date).length,
  };
}

export const guideStatus: Record<string, string> = {
  "1": "Generada",
  "2": "En tránsito",
  "3": "Novedad",
  "4": "Entregada a destino",
  "5": "Devolución a origen",
  "6": "Indemnización por siniestro",
  "7": "Cancelada por transportadora",
  "8": "En reparto",
  "9": "Disponible para retiro en oficina",
};
