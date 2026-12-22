import assert from "node:assert/strict";
import { test } from "node:test";
import { demoGuidePage, guidePageRequest } from "../lib/guide-page.ts";
import { boardGuideDeparture, guideRemissionNumber, guideStatusDuration, guideWithStatusDates, isPriorPendingDispatch, type Guide } from "../lib/logistics.ts";

const date = "2026-11-20";
const guides: Guide[] = Array.from({ length: 57 }, (_, index) => ({
  id: String(index).padStart(2, "0"), number: String(8000 + index), created: date + "T10:00:00-05:00",
  shipped: "", final: "", city: "Medellín", carrier: "Transportadora", status: "", state: "1",
  active: index !== 56, pending: true, relation: "", reference: "RM-" + index, returnNumber: "",
}));

test("La columna de remisión funciona con guías ya sincronizadas y distingue las facturas", () => {
  assert.equal(guideRemissionNumber({ reference: "REMISIÓN DE VENTA 12345" }), "12345");
  assert.equal(guideRemissionNumber({ reference: "Nota de remisión de venta RM 12345" }), "RM-12345");
  assert.equal(guideRemissionNumber({ reference: "RM-12345" }), "RM-12345");
  assert.equal(guideRemissionNumber({ reference: "FACTURA DE VENTA 12345" }), "");
  assert.equal(guideRemissionNumber({ reference: "REMISIÓN DE VENTA 12345", remissionNumber: "RM-12345" }), "RM-12345");
  assert.equal(guideRemissionNumber({ reference: "RM-12345", remissionNumber: "" }), "");
  const legacy = { ...guides[0], reference: "REMISIÓN DE VENTA RM 12345" };
  const result = demoGuidePage([legacy], guidePageRequest("guias", date, new URLSearchParams("buscar=RM-12345")));
  assert.equal(result.rows.length, 1);
});

test("Las guías tienen un orden estable y el expediente se conserva fuera de la página", () => {
  const first = demoGuidePage(guides, guidePageRequest("guias", date, new URLSearchParams("guia=00")));
  const second = demoGuidePage(guides, guidePageRequest("guias", date, new URLSearchParams("pagina=999")));
  assert.equal(first.rows.length, 50);
  assert.equal(first.total, 56);
  assert.equal(first.counts.today, 56);
  assert.equal(first.selected?.id, "00");
  assert.equal(second.page, 2);
  assert.deepEqual([...first.rows, ...second.rows].map(({ id }) => id), guides.filter(({ active }) => active).map(({ id }) => id).reverse());
});

test("Filtra antes de contar y mantiene las opciones para cambiar de ciudad", () => {
  const differentCity = { ...guides[0], id: "otro", city: "Bogotá" };
  const request = guidePageRequest("guias", date, new URLSearchParams("estado=pendientes&buscar=RM-0&excluir=on"));
  const result = demoGuidePage([...guides, differentCity], request);
  assert.deepEqual(result.rows.map(({ id }) => id), ["00"]);
  assert.equal(result.available, 1);
  assert.deepEqual(result.cities, ["Bogotá", "Medellín"]);
});

test("Pendientes exige guía externa sin relación y respeta la salida local", () => {
  const rows = [
    { ...guides[0], pending: false, shipped: date, state: "2" },
    { ...guides[1], carrier: "Transportadora Nómada-Moto Partes" },
    { ...guides[2], carrier: "" },
    { ...guides[3], city: "Bogotá D.C.", shipped: date },
    { ...guides[4], city: "Soacha" },
    { ...guides[5], relation: "RD-22" },
    { ...guides[6], dispatchDate: date },
    { ...guides[7], hasGuideNumber: false },
    { ...guides[8], created: "2026-11-19", shipped: date },
  ];
  const pending = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estado=pendientes")));
  const backlog = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estado=arrastre")));
  assert.deepEqual(pending.rows.map(({ id }) => id), ["04", "00"]);
  assert.deepEqual(backlog.rows.map(({ id }) => id), ["08"]);
  assert.equal(pending.counts.today, 2);
  assert.equal(pending.counts.backlog, 1);
});

test("El motivo de pendiente corresponde únicamente a guías de días anteriores sin despacho", () => {
  const prior = { ...guides[0], created: "2026-11-19T10:00:00-05:00" };
  assert.equal(isPriorPendingDispatch(prior, date), true);
  assert.equal(isPriorPendingDispatch(guides[0], date), false);
  assert.equal(isPriorPendingDispatch({ ...prior, relation: "RD-22" }, date), false);
  assert.equal(isPriorPendingDispatch({ ...prior, state: "4" }, date), false);
});

test("Seguimiento abre el expediente buscado y conserva todas las guías debajo", () => {
  const result = demoGuidePage(guides, guidePageRequest("seguimiento", date, new URLSearchParams("buscar=8000")));
  assert.equal(result.selected?.id, "00");
  assert.equal(result.total, guides.length);
  assert.equal(result.rows.length, 50);
  assert(!result.rows.some(({ id }) => id === "00"));
  const missing = demoGuidePage(guides, guidePageRequest("seguimiento", date, new URLSearchParams("buscar=9999")));
  assert.equal(missing.selected, null);
  assert.equal(missing.total, guides.length);
});

test("Filtra devoluciones por fecha final y por motivo registrado", () => {
  const returned = [
    { ...guides[0], state: "5", final: "2026-11-04" },
    { ...guides[1], state: "5", final: "2026-11-05" },
    { ...guides[2], state: "5", final: "2026-10-30" },
    { ...guides[3], state: "5", final: "2026-11-21" },
  ];
  const reasons = new Map([["00", "Cliente ausente"], ["02", "Cliente ausente"]]);
  for (const [reason, id] of [["Cliente ausente", "00"], ["sin-clasificar", "01"]]) {
    const query = new URLSearchParams({ periodo: "2026-11", motivo: reason });
    const result = demoGuidePage(returned, guidePageRequest("devoluciones", date, query), reasons);
    assert.deepEqual(result.rows.map((guide) => guide.id), [id]);
  }
});

test("Despachos usa la salida local y exige una relación para otras ciudades", () => {
  const rows = [
    { ...guides[0], city: "Bogotá D.C.", shipped: date },
    { ...guides[1], city: "Soacha", shipped: date },
    { ...guides[2], city: "Medellín", shipped: date },
    { ...guides[3], city: "Cali", dispatchDate: date, shipped: "2026-11-19" },
    { ...guides[4], city: "Pasto", dispatchDate: date, active: false },
  ];
  const request = guidePageRequest("guias", date, new URLSearchParams("estado=despachadas"));
  const page = demoGuidePage(rows, request);
  assert.deepEqual(page.rows.map(({ id }) => id), ["03", "01", "00"]);
  assert.equal(page.counts.shipped, 3);
  assert.equal(demoGuidePage(rows, { ...request, exclude: true }).total, 1);
});

test("El estado de la guía se combina con el grupo y excluye las anuladas del tablero", () => {
  const rows = [
    { ...guides[0], state: "4", city: "Bogotá", shipped: date },
    { ...guides[1], state: "2", city: "Bogotá", shipped: date },
    { ...guides[2], state: "4", city: "Bogotá", active: false },
    { ...guides[3], state: "4" },
    { ...guides[4], state: "7" },
    { ...guides[5], state: "" },
  ];
  const filtered = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estado=despachadas&estadoGuia=4")));
  assert.deepEqual(filtered.rows.map(({ id }) => id), []);
  const local = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estado=despachadas&estadoGuia=despachado")));
  assert.deepEqual(local.rows.map(({ id }) => id), ["01", "00"]);
  assert.equal(local.counts.shipped, 2);
  const cancelled = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estadoGuia=anulada")));
  assert(!cancelled.rows.some(({ id }) => id === "02"));
  assert.equal(cancelled.total, 5);
  assert.equal(demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("guia=02"))).selected, null);
  assert.equal(demoGuidePage(rows, guidePageRequest("seguimiento", date, new URLSearchParams("guia=02"))).selected?.id, "02");
  const carrierCancelled = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estadoGuia=7")));
  assert.deepEqual(carrierCancelled.rows.map(({ id }) => id), ["04"]);
  const noStatus = demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams("estadoGuia=sin-estado")));
  assert.deepEqual(noStatus.rows.map(({ id }) => id), ["05"]);
  assert.equal(guidePageRequest("guias", date, new URLSearchParams("estadoGuia=inventado")).guideStatus, "");
});

test("Seguimiento encuentra clientes por nombre sin tildes y por teléfono con indicativo", () => {
  const rows = [
    { ...guides[0], recipient: { name: "Ángela Núñez", phone: "+57 300 555 0101", secondPhone: "" } },
    { ...guides[1], recipient: { name: "Ángela Núñez", phone: "", secondPhone: "311 555 0202" } },
  ];
  const search = (buscar: string) => demoGuidePage(rows, guidePageRequest("seguimiento", date, new URLSearchParams({ buscar })));
  assert.equal(search("+57 311 555 0202").selected?.id, "01");
  assert.equal(search("angela nunez").selected, null);
  assert.equal(search("angela nunez").matches.length, 2);
  assert.equal(search(rows[0].number).selected?.id, "00");
});

test("La duración usa fechas conocidas o el mínimo observado y omite Bogotá y Soacha", () => {
  const delivery = { ...guides[0], state: "4", final: "2026-11-18" };
  assert.deepEqual(guideStatusDuration(delivery, date), { days: 2, minimum: false });
  for (const city of ["Bogotá", "Soacha"]) assert.equal(guideStatusDuration({ ...delivery, city }, date), null);
  assert.deepEqual(guideStatusDuration({ ...delivery, state: "2", stateSince: "2026-11-17", stateSinceEstimated: true }, date), { days: 3, minimum: true });
});

test("Una fecha de envío en una guía generada requiere un despacho confirmado", () => {
  const pending = { ...guides[0], shipped: date };
  assert.equal(boardGuideDeparture(pending), "");
  assert.equal(boardGuideDeparture({ ...pending, dispatchDate: "2026-11-21" }), "2026-11-21");
  assert.equal(boardGuideDeparture({ ...pending, state: "2" }), date);
  assert.equal(boardGuideDeparture({ ...pending, state: "2", active: false }), "");
});

test("Las entregadas sin relación quedan fuera de los pendientes antiguos", () => {
  const old = { ...guides[0], created: "2026-11-19T10:00:00-05:00" };
  const delivered = { ...old, id: "entregada", state: "4" };
  const page = demoGuidePage([old, delivered], guidePageRequest("guias", date, new URLSearchParams("estado=arrastre")));
  assert.equal(page.counts.backlog, 1);
  assert.deepEqual(page.rows.map(({ id }) => id), [old.id]);
});

test("La duración de Seguimiento usa la transición global, no cada movimiento de transportadora", () => {
  const guide = { ...guides[0], state: "2" };
  const updated = guideWithStatusDates(guide, { ...guide, stateSince: date, stateSinceEstimated: true }, [
    { state: "2", date }, { state: "2", date: "2026-11-18" }, { state: "1", date: "2026-11-17" },
  ]);
  assert.deepEqual(guideStatusDuration(updated, date), { days: 2, minimum: false });
  const incomplete = guideWithStatusDates(guide, null, [{ state: "2", date: "2026-11-18" }]);
  assert.deepEqual(guideStatusDuration(incomplete, date), { days: 2, minimum: true });
});

test("Nómada Moto aparece como Despachado cuando Effi no informa un estado", () => {
  const internal = { ...guides[0], carrier: "TRANSPORTADORA NÓMADA MOTO PARTES", state: "" };
  const rows = [
    internal,
    { ...guides[1], state: "" },
    { ...internal, id: "02", state: "4" },
    { ...internal, id: "03", active: false },
  ];
  const withStatus = (status: string) =>
    demoGuidePage(rows, guidePageRequest("guias", date, new URLSearchParams({ estadoGuia: status }))).rows.map(({ id }) => id);
  assert.deepEqual(withStatus("despachado"), ["00"]);
  assert.deepEqual(withStatus("sin-estado"), ["01"]);
  assert.deepEqual(withStatus("4"), ["02"]);
  assert(!withStatus("anulada").includes("03"));
});
