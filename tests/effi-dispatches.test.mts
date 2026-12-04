import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const day = "2026-12-03";
const detail = { empresa_ref: "1", t_trans_ref: "4", sucursal_ref: "2", id_ref: "35" };
const guide = { empresa: "1", vigente: "1", ...detail };
const relation = (id: string) => ({ id, sucursal: "2", fecha_despacho: day, lista_detalles: [detail] });
const { outputText } = ts.transpileModule(readFileSync(new URL("../lib/effi-insights.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function fixture(relations: ReturnType<typeof relation>[], alreadyRead: Record<string, string>[], fallback = [guide]) {
  const lookups: URL[] = [];
  const exports = {} as { effiDailyDispatches(date: string): Promise<{ guides: { relation: string }[] }> };
  const modules: Record<string, unknown> = {
    "next/cache": { unstable_cache: (run: unknown) => run },
    "./logistics": { isLocalDispatch: () => false },
    "./logistics-sync": { normalizeGuide: () => ({ id: "guia-fixture", relation: "" }) },
    "./effi-return-indicator": { effiHeaders: () => ({}), textValue: (value: unknown) => String(value ?? ""), metric: Number },
  };
  runInNewContext(outputText, {
    exports, process: { env: { EFFI_COMPANY_ID: "1" } }, AbortSignal, URLSearchParams,
    require: (name: string) => modules[name] ?? {},
    fetch: async (request: string) => {
      const url = new URL(request);
      const data = url.pathname.endsWith("/relacion_despacho") ? relations : url.searchParams.has("id_ref") ? fallback : alreadyRead;
      if (url.searchParams.has("id_ref")) lookups.push(url);
      return { ok: true, json: async () => ({ ok: true, data: [...data], paginacion: { total_paginas: 1, total: data.length } }) };
    },
  });
  return { load: () => exports.effiDailyDispatches(day), lookups };
}

test("Cuenta la guía ya leída cuando su documento identifica una sola relación, sin repetir la consulta", async () => {
  const effi = fixture([relation("20")], [guide]);
  const { guides } = await effi.load();
  assert.equal(guides.length, 1);
  assert.equal(guides[0].relation, "20");
  assert.equal(effi.lookups.length, 0);
});

test("Un documento en dos relaciones requiere que la guía identifique su relación", async () => {
  const relations = [relation("20"), relation("21")];
  const ambiguous = fixture(relations, [guide]);
  assert.equal((await ambiguous.load()).guides.length, 0);
  const confirmed = fixture(relations, [{ ...guide, sucursal_relacion_despacho: "2", id_relacion_despacho: "21" }]);
  const { guides } = await confirmed.load();
  assert.equal(guides.length, 1);
  assert.equal(guides[0].relation, "21");
});

test("Busca documentos ausentes en el primer listado con filtro de empresa", async () => {
  const effi = fixture([relation("20")], []);
  assert.equal((await effi.load()).guides.length, 1);
  assert.equal(effi.lookups.length, 1);
  assert.equal(effi.lookups[0].searchParams.get("empresa"), "1");
  assert.equal(effi.lookups[0].searchParams.get("id_ref"), "35");
});
