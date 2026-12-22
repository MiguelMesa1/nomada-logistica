import assert from "node:assert/strict";
import { test } from "node:test";
import { continueLogisticsQuestion, simpleReport } from "../lib/logybot-simple-report.ts";
import { formatReport, readReportPlan, reportTypes, uniqueOrderRows } from "../lib/logybot-reports.ts";
import { canAccess } from "../lib/logistics.ts";

const today = "2026-11-30";
test("Interpreta pedidos por destino y mes en lenguaje natural, sin duplicar remisiones", () => {
  for (const question of ["Pedidos a bogota en octubre", "Cuantos pedidos hubieron a bogotá en octubre", "Cuántos pedidos hubo para Bogotá en octubre"]) {
    const plan = simpleReport(question, today);
    assert.ok(plan && typeof plan === "object", question);
    assert.deepEqual([plan.tipo, plan.ciudad, plan.desde, plan.hasta], ["pedidos", "bogota", "2026-10-01", "2026-10-31"]);
    const rows = uniqueOrderRows([
      { key: "1:1:1", created: "2026-10-03", ciudad: "Bogotá D.C.", transportadora: "TCC" },
      { key: "1:1:1", created: "2026-10-04", ciudad: "Bogotá", transportadora: "Coordinadora" },
      { key: "1:2:1", created: "2026-10-04", ciudad: "Bogotá", transportadora: "TCC" },
      { key: "1:1:2", created: "2026-10-05", ciudad: "Soacha", transportadora: "TCC" },
    ]);
    assert.match(formatReport(plan, rows, "Effi"), /período: 2\./);
  }
  const follow = simpleReport("¿Y a Medellín?", today, "Pedidos a Bogotá en octubre");
  assert.ok(follow && typeof follow === "object");
  assert.equal(follow.ciudad, "medellin");
});
test("Acepta semanas, últimos días, fechas explícitas y estados de novedades", () => {
  const now = "2026-12-09";
  const cases = [
    ["Despachos de esta semana", "despachadas", "2026-12-07", now, ""],
    ["Entregas a Cúcuta en los últimos 7 días por transportadora", "entregas", "2026-12-03", now, ""],
    ["Novedades por aprobar de la semana pasada", "novedades", "2026-11-30", "2026-12-06", "Pendiente de aprobación"],
    ["¿Cuántas novedades pendientes hay?", "novedades", "2026-12-03", now, ""],
    ["Devoluciones del 2026-12-01 al 2026-12-05", "devueltas", "2026-12-01", "2026-12-05", ""],
    ["¿Cuántas guías están pendientes de retiro en oficina?", "abiertas", now, now, "Disponible para retiro en oficina"],
  ];
  for (const [question, tipo, desde, hasta, estado] of cases) {
    const plan = simpleReport(question, now);
    assert.ok(plan && typeof plan === "object", question);
    assert.deepEqual([plan.tipo, plan.desde, plan.hasta, plan.estado], [tipo, desde, hasta, estado]);
  }
  assert.equal(simpleReport("Entregas de los últimos 500 días", now), null);
});

test("Conserva el contexto cuando se completa el período y se piden varios filtros seguidos", () => {
  const start = continueLogisticsQuestion("Ayer", "¿Cuántas entregas hubo?");
  const filtered = continueLogisticsQuestion("¿Y a Medellín?", start);
  const grouped = continueLogisticsQuestion("Por transportadora", filtered);
  const plan = simpleReport("¿Y esta semana?", "2026-12-09", grouped);
  assert.ok(plan && typeof plan === "object");
  assert.deepEqual([plan.tipo, plan.ciudad, plan.grupo, plan.desde], ["entregas", "medellin", "transportadora", "2026-12-07"]);
  assert.equal(continueLogisticsQuestion("¿Y el historial?", "Guía 1234567890"), "el historial de la guía 1234567890");
});
test("El chat distingue entrega, despacho, relación y error interno", () => {
  for (const [question, type] of [
    ["¿Cuántas entregas hubo ayer por transportadora?", "entregas"],
    ["Cuántos pedidos salieron hoy", "despachadas"],
    ["Cuántas relaciones de despacho hubo en octubre", "relaciones"],
    ["Errores de empaque este mes por estado", "errores"],
    ["¿Cuántas guías están en tránsito?", "abiertas"],
  ]) {
    const plan = simpleReport(question, today);
    assert.ok(plan && typeof plan === "object", question);
    assert.equal(plan.tipo,type);
  }
  assert.equal(simpleReport("cuántas fallas hubo ayer",today),null);
  assert.equal(simpleReport("entregas en octubre solo de clientes nuevos",today),null);
});
test("Repreguntas, permisos y fechas se verifican antes de consultar", () => {
  const plan = simpleReport("¿Y ayer?",today,"Entregas hoy por transportadora");
  assert.ok(plan && typeof plan === "object");
  assert.equal(plan.desde,"2026-11-29");
  assert.equal(plan.grupo,"transportadora");
  assert.equal(readReportPlan({...plan,hasta:"2026-12-01"},today),null);
  assert.equal(readReportPlan({...plan,tipo:"errores",ciudad:"Cali"},today),null);
  assert.equal(canAccess("recuperacion",reportTypes.errores[0]),false);
});
test("Los filtros y los grupos respetan el mismo universo", () => {
  const plan = simpleReport("Entregas a Bogotá en octubre por transportadora",today);
  assert.ok(plan && typeof plan === "object");
  const reply = formatReport(plan,[{ciudad:"Bogotá D.C.",transportadora:"TCC"},{ciudad:"Soacha",transportadora:"Otra"}],"Prueba");
  assert.match(reply,/entrega: 1\./);
  assert.match(reply,/TCC · 1/);
  assert.doesNotMatch(reply,/Otra/);
  const carrier = simpleReport("Entregas de ayer con Inter Rapidísimo", today);
  assert.ok(carrier && typeof carrier === "object");
  assert.match(formatReport(carrier, [
    { transportadora: "INTER RAPIDÍSIMO EFFI | CON RECAUDO" }, { transportadora: "TCC" },
  ], "Prueba"), /entrega: 1\./);
});
