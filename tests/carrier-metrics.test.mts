import assert from "node:assert/strict";
import { test } from "node:test";
import { carrierComparison, destinationDeliveryWindow, idleAlert } from "../lib/carrier-metrics.ts";
import { canAccess, guideWithRecentStatus, type Guide } from "../lib/logistics.ts";

const guide: Guide = { id: "1:1:1", number: "100", created: "2026-09-10T10:00:00-05:00", shipped: "2026-10-31",
  city: "Bogotá", state: "2", final: "", carrier: "Prueba", active: true, pending: false, origin: "", status: "", relation: "", reference: "", returnNumber: "" };

test("Una alerta usa la última actividad, respeta el umbral y excluye los estados finales", () => {
  const check = (g: Guide, movement: string, threshold = 3) => idleAlert(g, movement, "2026-10-31", "2026-11-30", threshold);
  assert.equal(check(guide, "2026-11-27")?.days, 3);
  assert.equal(check(guide, "2026-11-27", 4), null);
  assert.equal(check({ ...guide, shipped: "2026-11-29" }, "2026-11-10"), null);
  assert.equal(check({ ...guide, state: "4" }, ""), null);
  assert.equal(check({ ...guide, state: "9" }, ""), null);
  assert.equal(check({ ...guide, active: false }, ""), null);
  assert.equal(check({ ...guide, shipped: "2026-10-10" }, "")?.atLeast, true);
});

test("Compara la cohorte enviada al destino, incluso si su entrega ocurre el mes siguiente", () => {
  const delivered = { ...guide, state: "4", final: "2026-11-02" };
  const rows = carrierComparison([guide, delivered, { ...delivered, final: "" }, { ...delivered, final: "2026-10-30" },
    { ...delivered, active: false }, { ...delivered, shipped: "2026-11-01" }, { ...delivered, city: "Soacha" },
    { ...guide, carrier: "Otra" }], "Bogotá", "2026-10-01", "2026-10-31", "2026-11-30");
  assert.deepEqual(rows[0], { carrier: "Prueba", sent: 4, delivered: 3, timed: 1, days: 2, rate: 75, average: 2 });
  assert.equal(rows[1].average, null);
  assert.equal(canAccess("recuperacion", "destinos"), true);
  assert.equal(canAccess("recuperacion", "turno"), false);
  assert.equal(canAccess("recuperacion", "alertas"), false);
});

test("El expediente usa un estado global reconocido del historial si la guía sigue como generada", () => {
  const generated = { ...guide, state: "1" };
  assert.equal(guideWithRecentStatus(generated, "4").state, "4");
  assert.equal(guideWithRecentStatus(generated, "Escaneo interno"), generated);
  assert.equal(guideWithRecentStatus(guide, "4"), guide);
  assert.equal(guideWithRecentStatus({ ...generated, active: false }, "4").state, "1");
});

test("La efectividad por destino cuenta solo las guías de los últimos tres meses hasta el corte local de Effi", () => {
  const { from, to } = destinationDeliveryWindow("2026-12-03", "2026-12-03T03:00:00Z");
  assert.deepEqual({ from, to }, { from: "2026-09-03", to: "2026-12-02" });
  assert.deepEqual(destinationDeliveryWindow("2024-05-31"), { from: "2024-02-29", to: "2024-05-31" });
  const rows = carrierComparison([
    { ...guide, shipped: "2026-09-02", state: "4" },
    { ...guide, shipped: "2026-09-03", state: "4", final: "2026-09-04" },
    { ...guide, shipped: "2026-12-02" },
    { ...guide, shipped: "2026-12-03", state: "4" },
  ], "Bogotá", from, to, to);
  assert.equal(rows[0].sent, 2);
  assert.equal(rows[0].delivered, 1);
  assert.equal(rows[0].rate, 50);
});
