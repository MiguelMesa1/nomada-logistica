import assert from "node:assert/strict";
import { test } from "node:test";
import { contactInstant, shiftPriority } from "../lib/shift.ts";
import { canAccess } from "../lib/logistics.ts";

test("El contacto sale de Programados al minuto acordado en Colombia", () => {
  const now = "2026-12-01T14:59:00.000Z";
  const contact = contactInstant("2026-12-01T10:00", Date.parse(now));
  assert.equal(contact, "2026-12-01T15:00:00.000Z");
  const item = { contact: contact!, due: "2026-11-30", priority: "Alta" };
  assert.equal(shiftPriority(item, now, "2026-12-01"), 3);
  assert.equal(shiftPriority(item, contact!, "2026-12-01"), 0);
  assert.equal(contactInstant("2026-02-30T12:00", 0), null);
  assert.equal(contactInstant("2026-12-01T10:00", Date.parse(contact!)), null);
});

test("El turno muestra primero vencidos y conserva el acceso por área", () => {
  const priority = (due: string, priority: string) => shiftPriority({ due, priority, contact: "" }, "2026-12-01T15:00:00Z", "2026-12-01");
  assert.ok(priority("2026-11-30", "Media") < priority("", "Alta"));
  assert.ok(priority("2026-12-01", "Media") < priority("", "Media"));
  assert.equal(canAccess("bodega", "turno"), false);
  assert.equal(canAccess("pqrs", "turno"), true);
  assert.equal(canAccess("recuperacion", "turno"), false);
});
