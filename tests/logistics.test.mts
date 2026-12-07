import assert from "node:assert/strict";
import { test } from "node:test";
import { canSyncLogisticsSource, logisticsRoleSelection, taskCompletedAt, taskCompletionStaysOnBoard, withActiveLogisticsRole } from "../lib/logistics.ts";
import { canAccess, canManageAssignedCase, canManagePackingErrors, guideCounts, guideKey, isOpenManagement, isTaskOverdue, matchesCaseSearch, packingErrorFromChange, warehouseErrorReason, workRecordFromRow, type Guide, type WorkRecord } from "../lib/logistics.ts";

test("PQRS puede actualizar Effi, y Master Key requiere Administración", () => {
  assert.equal(canSyncLogisticsSource("pqrs", "effi"), true);
  assert.equal(canSyncLogisticsSource("pqrs", "master"), false);
  assert.equal(canSyncLogisticsSource("bodega", "effi"), false);
  assert.equal(canSyncLogisticsSource("recuperacion", "effi"), false);
  assert.equal(canSyncLogisticsSource("administrador", "effi"), true);
  assert.equal(canSyncLogisticsSource("administrador", "master"), true);
});

test("Las notas posteriores no cambian el día en que se completó una tarea", () => {
  const task = { updated: "2026-12-04T16:00:00.000Z" };
  const completion = { at: "2026-12-03T19:00:00.000Z", state: "Completada" };
  const previousCompletion = { at: "2026-12-01T18:00:00.000Z", state: "Completada" };
  const reopened = { at: "2026-12-02T18:00:00.000Z", state: "En proceso" };
  const laterNote = { at: task.updated, state: "Completada" };
  assert.equal(taskCompletedAt(task, [reopened, laterNote, previousCompletion, completion]), completion.at);
  assert.equal(taskCompletedAt(task, []), task.updated);
});

test("Una tarea terminada permanece en el tablero hasta el vencimiento inclusive", () => {
  const today = "2026-12-04";
  assert.equal(taskCompletionStaysOnBoard("2026-12-06", "2026-12-03", today), true);
  assert.equal(taskCompletionStaysOnBoard(today, "2026-12-03", today), true);
  assert.equal(taskCompletionStaysOnBoard("2026-12-03", "2026-12-03", today), false);
  assert.equal(taskCompletionStaysOnBoard("2026-12-03", today, today), true);
  assert.equal(taskCompletionStaysOnBoard("", today, today), true);
  assert.equal(taskCompletionStaysOnBoard("", "2026-12-03", today), false);
});

test("Solo la persona asignada y Administración pueden editar casos asignados de PQRS y Oficina", () => {
  const advisor = { id: "asesor", role: "pqrs" } as const;
  const admin = { id: "admin", role: "administrador" } as const;
  for (const type of ["pqrs", "oficina"]) {
    const record = { type, assigned: "otro-asesor" };
    assert.equal(canManageAssignedCase(advisor, record), false);
    assert.equal(canManageAssignedCase(admin, record), true);
    assert.equal(canManageAssignedCase(advisor, { ...record, assigned: advisor.id }), true);
    assert.equal(canManageAssignedCase(advisor, { ...record, assigned: "" }), true);
  }
});

test("La bandeja distingue casos pendientes y finalizados, incluidos los estados anteriores de Oficina", () => {
  assert(isOpenManagement("oficina", "En gestión"));
  assert(!isOpenManagement("oficina", "Cerrado"));
  assert(!isOpenManagement("oficina", "Gestión finalizada"));
  assert(isOpenManagement("pqrs", "Reabierto"));
  assert(!isOpenManagement("pqrs", "Resuelto"));
  assert(matchesCaseSearch(" direccion ", "Confirmación de dirección", "24001"));
  assert(matchesCaseSearch("24001", "Confirmación de dirección", "24001"));
  assert(!matchesCaseSearch("24002", "Confirmación de dirección", "24001"));
});

test("Marca en atraso solo las tareas abiertas con vencimiento anterior al día operativo", () => {
  const today = "2026-11-30";
  const overdue = { due: "2026-11-29", state: "En proceso" };
  assert(isTaskOverdue(overdue, today));
  assert(isTaskOverdue({ ...overdue, state: "Bloqueada" }, today));
  assert(!isTaskOverdue({ ...overdue, due: today }, today));
  assert(!isTaskOverdue({ ...overdue, due: "" }, today));
  assert(!isTaskOverdue({ ...overdue, state: "Completada" }, today));
  assert(!isTaskOverdue({ ...overdue, state: "Cancelada" }, today));
});

test("Normaliza las fechas Date de PostgreSQL al leer un caso PQRS", () => {
  const at = "2026-11-27T02:17:00.000Z";
  const updated = "2026-11-27T13:08:00.000Z";
  const record: WorkRecord = { id: "caso-1", type: "pqrs", title: "Guía pendiente", state: "Abierto", guide: "9001",
    detail: "", due: "", priority: "", assigned: "", value: 0, review: "", author: "Asesor", at, updated };
  assert.deepEqual(workRecordFromRow({ ...record, at: new Date(at), updated: new Date(updated) }), record);
  assert.deepEqual(workRecordFromRow(record), record);
});
import { warehousePlan, warehouseZones } from "../lib/warehouse-plan.ts";

test("PWA y escritorio usan la misma matriz con cuatro perfiles", () => {
  assert.equal(canAccess("administrador", "administracion"), true);
  assert.equal(canAccess("bodega", "tareas"), true);
  assert.equal(canAccess("bodega", "turno"), false);
  assert.equal(canAccess("bodega", "mapa"), true);
  assert.equal(canAccess("bodega", "guias"), true);
  assert.equal(canAccess("bodega", "alertas"), false);
  assert.equal(canAccess("bodega", "destinos"), false);
  assert.equal(canAccess("bodega", "administracion"), false);
  assert.equal(canAccess("bodega", "devoluciones"), false);
  assert.equal(canAccess("bodega", "pqrs"), false);
  assert.equal(canAccess("bodega", "asistente"), false);
  assert.equal(canAccess("pqrs", "asistente"), true);
  assert.equal(canAccess("pqrs", "alertas"), true);
  assert.equal(canAccess("recuperacion", "alertas"), false);
  assert.equal(canAccess("recuperacion", "asistente"), true);
  assert.equal(canAccess("administrador", "seguimiento"), true);
  assert.equal(canAccess("pqrs", "seguimiento"), true);
  assert.equal(canAccess("recuperacion", "seguimiento"), false);
  assert.equal(canAccess("pqrs", "destinos"), true);
  assert.equal(canManagePackingErrors("pqrs"), true);
  assert.equal(canManagePackingErrors("bodega"), false);
  assert.equal(canAccess("recuperacion", "destinos"), true);
  assert.equal(canAccess("recuperacion", "guias"), false);
});

test("Una cuenta puede seleccionar solo sus roles asignados y conserva el principal cuando se revoca uno", () => {
  const access = logisticsRoleSelection("pqrs", ["pqrs", "recuperacion", "recuperacion"]);
  assert.deepEqual(access, { role: "pqrs", extraRoles: ["recuperacion"] });
  assert.equal(logisticsRoleSelection("pqrs", ["otro"]), null);
  const user = { id: "cuenta-a", name: "Operaciones", active: true, role: "pqrs", extra_roles: ["recuperacion"] } as const;
  const account = { ...user, extra_roles: [...user.extra_roles] };
  assert.equal(withActiveLogisticsRole(account, "cuenta-a:recuperacion").role, "recuperacion");
  assert.equal(withActiveLogisticsRole(account, "cuenta-a:administrador").role, "pqrs");
  assert.equal(withActiveLogisticsRole(account, "otra-cuenta:recuperacion").role, "pqrs");
  assert.equal(withActiveLogisticsRole({ ...account, extra_roles: [] }, "cuenta-a:recuperacion").role, "pqrs");
});

test("El arrastre conserva su fecha y las guías inactivas quedan fuera de los conteos", () => {
  const date = "2026-11-19";
  const row: Guide = { id: "1:1:1", number: "1", created: date, shipped: "", final: "", city: "Cali", carrier: "Coordinadora", status: "",
    state: "1", active: true, pending: true, relation: "", reference: "", returnNumber: "" };
  assert.deepEqual(guideCounts([
    row,
    { ...row, id: "1:1:2", created: "2026-11-17" },
    { ...row, id: "1:1:3", created: "2026-11-18", shipped: date, dispatchDate: date, pending: false, state: "2" },
    { ...row, id: "1:1:4", active: false },
    { ...row, id: "1:1:5", created: "2026-11-17", relation: "RD-22", pending: false, state: "" },
  ], date), { created: 1, shipped: 1, today: 1, backlog: 1 });
});

test("Una guía se identifica por empresa, sucursal e ID interno", () => {
  assert.notEqual(guideKey("1", "2", "20"), guideKey("1", "3", "20"));
  assert.notEqual(guideKey("1", "2", "20"), guideKey("2", "2", "20"));
  assert.throws(() => guideKey("1", "", "20"));
});

test("Solo la causa elegida en Cambios genera un error de empaque vinculado", () => {
  const change: WorkRecord = {
    id: "cambio-1", type: "cambios", title: "Kit equivocado", state: "Pendiente", guide: "9001",
    detail: "Nombre del cliente: Ejemplo\nError de bodega", due: "", priority: "", assigned: "",
    value: 0, review: "Recibido", author: "Asesor", at: "2026-11-26T10:00:00Z", updated: "2026-11-26T10:00:00Z",
  };
  assert.equal(packingErrorFromChange(change, "Otro motivo", "error-1"), null);
  assert.equal(packingErrorFromChange({ ...change, type: "pqrs" }, warehouseErrorReason, "error-1"), null);
  const report = packingErrorFromChange(change, warehouseErrorReason, "error-1");
  assert.equal(report?.assigned, change.id);
  assert.equal(report?.guide, change.guide);
  assert.equal(report?.state, "Detectado");
  assert.doesNotMatch(report?.detail ?? "", /Nombre del cliente/);
});

test("Personaliza nombres y productos conservando la geometría de cada zona", () => {
  const defaults = warehouseZones.find(({ id }) => id === "estante-1")!;
  const plan = warehousePlan([{ id: defaults.id, name: "Estante A", products: "Farolas\nCortavientos" }]);
  const edited = plan.find(({ id }) => id === defaults.id)!;
  assert.equal(edited.name, "Estante A");
  assert.equal(edited.short, "Estante A");
  assert.deepEqual(edited.contents, ["Farolas", "Cortavientos"]);
  assert.deepEqual(edited.box, defaults.box);
  assert.deepEqual(warehousePlan([{ id: defaults.id, name: defaults.name, products: "" }]).find(({ id }) => id === defaults.id)?.contents, []);
  assert.deepEqual(warehousePlan([]), warehouseZones);
});
