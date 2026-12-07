import assert from "node:assert/strict";
import { test } from "node:test";
import { canSolveEffiNovelty, confirmedEffiSolutions, effiSolutionCatalog, effiSolutionPayload, normalizeEffiNovelty, readEffiSolutionReceipt } from "../lib/effi-novelty.ts";

const item = normalizeEffiNovelty({ empresa: "5", id: "41", id_novedad: "17", sucursal_guia: "2",
  guia_novedad: "12345678", transportadora_efficommerce: "9", t_novedad: "2", est_novedad: "1",
  guia_inicial_adicional: "1", vigente: "1", vigente_guia: "1", cant_gestion: "0", url_foto: "javascript:alert(1)" });
const same = { empresa: "5", transportadora_efficommerce: "9", id_novedad: "17", est_gestion: "2" };
const returnOption = { ...same, id_solucion: "7", nombre_solucion: "Devolver a remitente inicial" };
const deliveryOption = { ...same, id_solucion: "11", nombre_solucion: "Volver a ofrecer", fecha_nueva_entrega: "2026-12-08",
  destinatario_gestion: "Cliente", direccion_gestion: "Dirección", telefonos_gestion: "3000000000" };
const makeForm = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
};

test("Usa el ID real de la novedad y solo ofrece soluciones confirmadas para el motivo y la transportadora", () => {
  assert.equal(item.key, "2:41");
  assert.equal(item.photo, "");
  assert.equal(canSolveEffiNovelty(item), true);
  assert.equal(canSolveEffiNovelty({ ...item, state: "2" }), false);
  assert.deepEqual(confirmedEffiSolutions([returnOption, deliveryOption, { ...deliveryOption, id_solucion: "21", id_novedad: "18" },
    { ...returnOption, id_solucion: "22", est_gestion: "3" }, { ...returnOption, id_solucion: "23", empresa: "6" }], item), [
    { id: "7", name: returnOption.nombre_solucion, delivery: false }, { id: "11", name: deliveryOption.nombre_solucion, delivery: true },
  ]);
});

test("Exige descripción y datos de reentrega, y omite los datos de entrega cuando es una devolución", () => {
  const options = confirmedEffiSolutions([returnOption, deliveryOption], item);
  const today = "2026-12-07";
  assert.equal(effiSolutionPayload(item, options, makeForm({ solution: "7", description: " " }), today), null);
  assert.equal(effiSolutionPayload(item, options, makeForm({ solution: "11", description: "Entregar nuevamente" }), today), null);
  const delivery = { solution: "11", description: "  Confirmado  ", recipient: "Cliente", address: "Dirección", phones: "3000000000" };
  assert.equal(effiSolutionPayload(item, options, makeForm({ ...delivery, date: today }), today), null);
  assert.equal(effiSolutionPayload(item, options, makeForm({ ...delivery, date: "2026-12-13" }), today), null);
  assert.deepEqual(effiSolutionPayload(item, options, makeForm({ ...delivery, date: "2026-12-12" }), today), {
    id_novedad: 41, empresa_novedad: 5, gestion: "Confirmado", id_solucion: 11, fecha_nueva_entrega: "2026-12-12",
    destinatario: "Cliente", direccion: "Dirección", telefonos: "3000000000",
  });
  assert.deepEqual(effiSolutionPayload(item, options, makeForm({ ...delivery, solution: "7", date: "2026-12-12" }), today),
    { id_novedad: 41, empresa_novedad: 5, gestion: "Confirmado", id_solucion: 7 });
});

test("Incluye una opción ya en espera de envío y conserva el filtro por motivo", () => {
  const pickup = { ...deliveryOption, id_solucion: "12", est_gestion: "4", nombre_solucion: "Entregar en punto de recogida" };
  const options = confirmedEffiSolutions([returnOption, deliveryOption, pickup,
    { ...pickup, id_solucion: "13", id_novedad: "19" }], item);
  assert.deepEqual(options.map(({ id }) => id), ["7", "12", "11"]);
});

test("Coordinadora ofrece las cuatro opciones verificadas para el motivo 713", () => {
  const novelty = { ...item, carrierId: "6", reasonId: "713" };
  const options = effiSolutionCatalog(novelty);
  assert.ok(options);
  assert.deepEqual(options.map(({ id, delivery }) => [id, delivery]), [
    ["8", false], ["12", true], ["15", true], ["25", true],
  ]);
  assert.equal(effiSolutionCatalog({ ...novelty, carrierId: "9" }), null);
  assert.equal(effiSolutionCatalog({ ...novelty, reasonId: "714" }), null);
  const today = "2026-12-07";
  const base = { solution: "15", description: "Cliente confirmó una nueva dirección" };
  assert.equal(effiSolutionPayload(novelty, options, makeForm(base), today), null);
  assert.equal(effiSolutionPayload(novelty, options, makeForm({
    ...base, date: "2026-12-08", recipient: "Cliente", address: "Calle 10 # 20-30", phones: "3000000000",
  }), today)?.id_solucion, 15);
});

test("Separa recepción confirmada, rechazo explícito y resultado incierto sin asumir un estado", async () => {
  const data = { empresa_novedad: "5", id_novedad: "41", id: "1", id_solucion: "7", est_gestion: "4", est_novedad: "2" };
  assert.deepEqual(await readEffiSolutionReceipt(Response.json({ ok: true, data }, { status: 201 }), item, 7),
    { rejected: false, id: "1", state: "4", noveltyState: "2" });
  assert.deepEqual(await readEffiSolutionReceipt(Response.json({ ok: false }, { status: 400 }), item, 7), { rejected: true });
  await assert.rejects(readEffiSolutionReceipt(Response.json({ ok: false }, { status: 503 }), item, 7));
  await assert.rejects(readEffiSolutionReceipt(Response.json({ ok: true, data: { ...data, id_novedad: "18" } }, { status: 201 }), item, 7));
});
