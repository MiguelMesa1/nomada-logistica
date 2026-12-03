import { test } from "node:test";
import assert from "node:assert/strict";
import { officeArrival, carrierReceived, pickupBusinessDays } from "../lib/delivery-alerts.ts";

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
