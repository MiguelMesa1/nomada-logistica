import { test } from "node:test";
import assert from "node:assert/strict";
import { alertCaseTitles, indexAlertCases, linkedAlertCase } from "../lib/alert-cases.ts";
import { officeArrival, carrierReceived, matchesOfficeDays, pickupBusinessDays } from "../lib/delivery-alerts.ts";

test("Filtra días en oficina con límites inclusivos y una fecha de ingreso confirmada", () => {
  const today = "2026-12-04";
  assert.equal(matchesOfficeDays("2026-12-04", today, null, 0), true);
  assert.equal(matchesOfficeDays("2026-12-01", today, 3, 3), true);
  assert.equal(matchesOfficeDays("2026-12-02", today, 3, null), false);
  assert.equal(matchesOfficeDays("2026-12-05", today, null, 3), false);
  assert.equal(matchesOfficeDays(null, today, null, 3), false);
});

test("Una gestión resuelta oculta su alerta, conserva otros motivos y permite una incidencia posterior", () => {
  const guide = { id: "17:1:12", number: "123456" };
  const resolved = { id: "caso-1", guide: guide.number, title: alertCaseTitles.actividad, state: "Resuelto",
    at: "2026-11-25T16:00:00Z", updated: "2026-11-27T02:00:00Z" };
  const cases = indexAlertCases([resolved], alertCaseTitles.actividad);
  assert.deepEqual(linkedAlertCase(cases, guide, "2026-11-24"), { id: "caso-1", resolved: true });
  assert.equal(linkedAlertCase(cases, guide, "2026-11-27"), undefined);
  assert.equal(linkedAlertCase(indexAlertCases([resolved], alertCaseTitles.vencidas), guide, "2026-11-24"), undefined);
  const reopened = { ...resolved, id: "caso-2", guide: guide.id, at: "2026-11-28T13:00:00Z", state: "Reabierto" };
  assert.deepEqual(linkedAlertCase(indexAlertCases([resolved, reopened], alertCaseTitles.actividad), guide, "2026-11-27"),
    { id: "caso-2", resolved: false });
});

const event = (day: string, state: string, carrierStatus = "") => ({ at: day+"T13:00:00Z", state, carrierStatus });

test("La permanencia usa el inicio de la estancia actual en horario colombiano", () => {
  const events = [event("2026-11-10","9"),event("2026-11-13","8"),event("2026-11-20","9"),event("2026-11-21","9")];
  assert.equal(officeArrival(events.reverse()),"2026-11-20");
  assert.equal(officeArrival([...events,event("2026-11-23","4")]),null);
  assert.equal(officeArrival([{ at:"2026-11-25T02:00:00Z",state:"9",carrierStatus:"" }]),"2026-11-24");
  assert.equal(officeArrival([]),null);
});
test("La recogida vence al corte hábil y tiene en cuenta fines de semana y festivos", () => {
  assert.equal(pickupBusinessDays("2026-11-27","2026-11-30","16:59","17:00"),0);
  assert.equal(pickupBusinessDays("2026-11-27","2026-11-30","17:00","17:00"),1);
  assert.equal(pickupBusinessDays("2026-11-27","2026-12-01","17:01","17:00"),2);
  assert.equal(pickupBusinessDays("2026-11-13","2026-11-17","17:00","17:00"),1);
  assert.equal(pickupBusinessDays("2026-04-01","2026-04-06","17:00","17:00"),1);
  assert.equal(pickupBusinessDays("2026-07-10","2026-07-13","17:00","17:00"),0);
  assert.equal(carrierReceived([event("2026-11-23","1","Generada Effi")]),false);
  assert.equal(carrierReceived([event("2026-11-23","1","Admitida")]),true);
});
