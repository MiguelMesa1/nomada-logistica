import assert from "node:assert/strict";
import { test } from "node:test";
import { destinationAutocomplete, destinationCarriers, destinationCityKeys, destinationCoverage, destinationKey, isExcludedCarrier } from "../lib/destination-coverage.ts";

const lookup = (filters: Record<string, string>) => destinationCoverage(new URLSearchParams(filters));

test("Abre con Coordinadora e Inter Rapidísimo sin consultar rutas", () => {
  const result = lookup({});
  assert.equal(destinationCarriers().length, 5);
  assert.equal(result.sources.length, 2);
  assert.deepEqual(result.carriers, ["Coordinadora", "Inter Rapidísimo"]);
  assert.equal(result.filters.origen, "Bogotá");
  assert.equal(result.searched, false);
  assert.deepEqual(result.rows, []);
});

test("Coordinadora ofrece únicamente las fichas de la hoja con recaudo", () => {
  const filters = { buscar: "Acacías", transportadora: "Coordinadora", origen: "Bogotá" };
  const result = lookup(filters);
  assert(result.total > 0);
  assert(result.rows.every(({ source, payment }) => source === "COORDINADORA CON RECAUDO" && payment === 1));
  assert.equal(lookup({ ...filters, recaudo: "no" }).total, 0);
  assert.equal(lookup({ ...filters, fuente: "COORDINADORA SIN RECAUDO" }).total, 0);
  assert.equal(lookup({ ...filters, origen: "Medellín" }).total, 0);
  assert.equal(lookup({ ...filters, general: "1" }).total, 0);
});

test("Incluye las fichas de recaudo por destino al consultar desde Bogotá", () => {
  const result = lookup({ buscar: "Acacias", transportadora: "Coordinadora" });
  assert.equal(result.filters.origen, "Bogotá");
  assert.equal(result.rows[0]?.source, "COORDINADORA CON RECAUDO");
  assert(result.rows.some(({ source, origin, payment }) => source === "COORDINADORA CON RECAUDO" && origin === "Bogotá" && payment === 1));
  const [coordinadora] = result.carrierResults;
  assert.equal(coordinadora.carrier, "Coordinadora");
  assert(coordinadora.payments.some(({ payment, withoutOrigin }) => payment === 1 && withoutOrigin === 0));
  assert.equal(coordinadora.payments.length, 1);
  assert.equal(result.total, coordinadora.payments.reduce((sum, { entries }) => sum + entries, 0));
});

test("Filtra origen y destino sin depender de tildes y limita la página de resultados", () => {
  const route = lookup({ buscar: "Cajicá", transportadora: "Inter Rapidísimo" });
  assert(route.rows.some(({ origin, destination, fields }) => origin === "BOGOTA" && destination === "CAJICA" &&
    fields["ANS - TIEMPOS DE ENTREGA"]));
  const first = lookup({ transportadora: "Inter Rapidísimo" });
  const second = lookup({ transportadora: "Inter Rapidísimo", pagina: "2" });
  assert.equal(first.rows.length, 30);
  assert.equal(second.rows.length, 30);
  assert.equal(second.total, first.total);
  assert(!second.rows.some(({ id }) => first.rows.some((row) => row.id === id)));
});

test("Una búsqueda de un municipio conocido evita mezclar destinos de nombre parecido", () => {
  const result = lookup({ buscar: "Cali", origen: "", transportadora: "Inter Rapidísimo" });
  assert(result.rows.length);
  assert(result.rows.every(({ destination }) => /^cali(?:$|[\s_(])/i.test(destination)));
  assert(lookup({ buscar: "Cajic", transportadora: "Inter Rapidísimo" }).total > 0);
});

test("Sugiere un municipio con letras intercambiadas sin atribuirle rutas hasta seleccionarlo", () => {
  const filters = { buscar: "Cajcia", transportadora: "Inter Rapidísimo" };
  const result = lookup(filters);
  assert.equal(result.total, 0);
  assert.equal(destinationKey(result.suggestions[0]?.name ?? ""), "cajica");
  const selected = lookup({ ...filters, buscar: result.suggestions[0].name });
  assert(selected.rows.length);
  assert(selected.rows.every(({ carrier }) => carrier === "Inter Rapidísimo"));
  assert.deepEqual(lookup({ ...filters, buscar: "zxqpwx" }).suggestions, []);
});

test("Reconoce variantes de nombre para consultar la cobertura y la efectividad del mismo municipio", () => {
  const filters = { origen: "", transportadora: "Inter Rapidísimo" };
  const result = lookup({ ...filters, buscar: "Santiago de Cali" });
  const canonical = lookup({ ...filters, buscar: "Cali" });
  assert(result.total > 0);
  assert.equal(result.destinationSearch, "Cali");
  assert.deepEqual(result.rows.map(({ id }) => id), canonical.rows.map(({ id }) => id));
  assert.deepEqual(destinationCityKeys("San José de Cúcuta"), ["cucuta", "san jose de cucuta"]);
});

test("Autocompleta La Guajira y respeta el recaudo y trayecto de Inter para el departamento elegido", () => {
  const department = destinationAutocomplete("la gua").find(({ kind }) => kind === "departamento");
  assert.equal(department?.name, "La Guajira");
  const options = destinationAutocomplete("albania", ["Inter Rapidísimo"]);
  assert(options.some(({ name, department }) => destinationKey(name) === "albania guajira" && department === "La Guajira"));
  const results = lookup({ buscar: "Albania", departamento: "La Guajira", transportadora: "Inter Rapidísimo" });
  assert(results.rows.length);
  assert(results.rows.every(({ destination, payment, fields }) => destinationKey(destination) === "albania guajira" &&
    payment === -1 && fields.TRAYECTO === "NACIONAL"));
  const regional = lookup({ buscar: "La Guajira", transportadora: "Inter Rapidísimo" });
  assert(regional.rows.some(({ destination, fields }) => destinationKey(destination) === "maicao" && fields.TRAYECTO === "DIFICIL ACCESO"));
  assert.equal(regional.destinationSearch, "");
});

test("Excluye Servientrega del catálogo, de las coincidencias y de los enlaces anteriores", () => {
  const coverage = lookup({ buscar: "Cali", origen: "" });
  assert(coverage.rows.length > 0);
  assert(!coverage.carriers.some(isExcludedCarrier));
  assert(!coverage.sources.some(({ name }) => isExcludedCarrier(name)));
  assert(!coverage.summary.some(({ carriers }) => carriers.some(isExcludedCarrier)));
  assert(!coverage.rows.some(({ carrier }) => isExcludedCarrier(carrier)));
  for (const [key, value] of [["transportadora", "Servientrega"], ["fuente", "SERVIENTREGA CON RECAUDO"]]) {
    const legacy = lookup({ [key]: value, buscar: "Cali" });
    assert.equal(legacy.searched, true);
    assert.equal(legacy.total, 0);
    assert.deepEqual(legacy.rows, []);
  }
  assert(isExcludedCarrier("  SERVIENTREGA S.A. "));
  assert(!isExcludedCarrier("Inter Rapidísimo"));
});

test("Mantiene distinguibles el origen Bogotá, la regional de Envía y todos los orígenes", () => {
  const query = new URLSearchParams({ buscar: "Cali", transportadora: "Envía" });
  assert.equal(destinationCoverage(query).total, 0);
  assert.equal(lookup({ buscar: "Cali", fuente: "ENVIA" }).total, 0);
  const regional = destinationCoverage(query, ["Envía"]);
  assert(regional.rows.length);
  assert(regional.rows.every(({ origin, fields }) => !origin && fields["Regional en la matriz"] === "BOGOTÁ"));
  query.set("origen", "");
  const all = destinationCoverage(query, ["Envía"]);
  assert(all.total > regional.total);
  assert.equal(destinationCoverage(query, []).total, 0);
});
