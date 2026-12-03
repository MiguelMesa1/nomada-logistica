import assert from "node:assert/strict";
import { test } from "node:test";
import { simpleReport } from "../lib/logybot-simple-report.ts";
import { formatReport, readReportPlan, reportTypes } from "../lib/logybot-reports.ts";
import { canAccess } from "../lib/logistics.ts";

const today = "2026-11-30";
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
});
