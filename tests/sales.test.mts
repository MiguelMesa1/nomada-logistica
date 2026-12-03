import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSheets, type Sheet } from "../lib/ingestion.ts";
import { csv, readFilters, summarize } from "../lib/sales.ts";

const salesHeader = ["pedido_id", "fecha_venta", "post_id", "ciudad", "departamento", "valor_total", "estado", "actualizado_en"];
const catalog: Sheet = [
  ["post_id", "nombre_creativo", "campana", "activo"],
  ["0012", "Kit de arrastre", "Repuestos", true],
  ["0024", "Frenado seguro", "Repuestos", false],
];
const aliases = [["alias", "ciudad_canonica", "departamento"], ["bogota", "Bogotá", "Bogotá D.C."]];

test("Consolida correcciones usando la marca de origen y preserva el Post ID de texto", () => {
  const load = parseSheets([salesHeader,
    ["P-1", "2026-11-11", "0012", "BOGOTA", "", 2000, "Pagado", "2026-11-11T10:00:00-05:00"],
    ["P-1", "2026-11-11", "0012", "BOGOTA", "", "$ 2.150,25", "Entregado", "2026-11-12T10:00:00-05:00"],
    ["P-2", "2026-02-30", "0012", "BOGOTA", "", 400, "Pagado", ""],
    ["P-3", "2026-11-11", 12, "BOGOTA", "", 400, "Pagado", ""],
  ], catalog, aliases);
  assert.deepEqual(load.orders.map(({ id, post, city, amount }) => ({ id, post, city, amount })),
    [{ id: "P-1", post: "0012", city: "Bogotá", amount: 2150.25 }]);
  assert.equal(load.issues.filter((item) => item.kind === "Fila inválida").length, 2);
  assert.equal(load.issues.filter((item) => item.kind === "Pedido duplicado").length, 1);
});

test("Rechaza encabezados incorrectos y aparta duplicados ambiguos", () => {
  assert.throws(() => parseSheets([["pedido_id"]], catalog), /Encabezados/);
  const load = parseSheets([salesHeader,
    ["P-1", "2026-11-11", "0012", "Bogotá", "", 300, "Pagado", ""],
    ["P-1", "2026-11-11", "0012", "Bogotá", "", 500, "Pagado", ""],
  ], catalog);
  assert.equal(load.orders.length, 0);
  assert.equal(load.issues[0].kind, "Pedido duplicado");
});

test("Cuadra ingresos por destino, conserva pedidos sin atribución y compara periodos iguales", () => {
  const load = parseSheets([salesHeader,
    ["A", "2026-11-11", "0012", "Bogotá", "Bogotá D.C.", 10.1, "Pagado"],
    ["B", "2026-11-12", "", "Bogotá", "Bogotá D.C.", 10.2, "Entregado"],
    ["C", "2026-11-12", "desconocido", "Cali", "Valle", 9.7, "Entregado"],
    ["D", "2026-11-12", "0012", "Bogotá", "Bogotá D.C.", 50, "Cancelado"],
    ["E", "2026-11-08", "0012", "Bogotá", "Bogotá D.C.", 20, "Pagado"],
  ], catalog);
  const filters = readFilters({ from: "2026-11-10", to: "2026-11-12" }, "2026-11-19");
  const accepted = ["pagado", "entregado"];
  const summary = summarize(load.orders, load.catalog, filters, accepted);
  assert.deepEqual(summary.totals, { registered: 4, orders: 3, revenue: 30, ticket: 10, unattributed: 1, cancelled: 1, returned: 0 });
  assert.equal(summary.previous.revenue, 20);
  assert.equal(summary.cities.reduce((sum, item) => sum + item.orders, 0), 3);
  assert.equal(summary.posts.find((item) => item.id === "0024")?.orders, 0);
  assert.equal(summarize(load.orders, load.catalog, { ...filters, city: "Bogotá", campaign: "Repuestos" }, accepted).totals.revenue, 10.1);
});

test("Exporta celdas con comillas y neutraliza fórmulas en textos de origen", () => {
  assert.equal(csv([["0012", "=HYPERLINK()", "a\"b", 7]]), '\uFEFF"0012";"\'=HYPERLINK()";"a""b";"7"');
});
