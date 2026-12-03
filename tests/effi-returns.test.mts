import assert from "node:assert/strict";
import { test } from "node:test";
import { carrierReturns } from "../lib/effi-return-indicator.ts";
import { effiRange } from "../lib/effi-return-snapshots.ts";

test("Acepta rangos entre meses y de un solo día, y rechaza fechas inválidas o futuras", () => {
  const today = "2026-11-27";
  assert.deepEqual(effiRange(today, "2026-10-28", "2026-11-04"), { from: "2026-10-28", to: "2026-11-04" });
  assert.deepEqual(effiRange(today, today, today), { from: today, to: today });
  assert.equal(effiRange(today, "2026-11-04", "2026-10-28"), null);
  assert.equal(effiRange(today, "2026-02-30", today), null);
  assert.equal(effiRange(today, today, "2026-11-28"), null);
});

test("Calcula devoluciones por transportadora con el denominador de Effi y el estado global 5", () => {
  const result = carrierReturns({
    transportadora: { categorias: ["Inter Rapidísimo", "Coordinadora"], valores: [100, 40] },
    transportadora_estado: {
      categorias: ["COORDINADORA", "INTER RAPIDÍSIMO"],
      series: [{ id: 3, datos: [5, 6] }, { id: "5", datos: [0, 17] }],
    },
  });
  assert.deepEqual(result, [
    { name: "Inter Rapidísimo", guides: 100, returned: 17, rate: 17 },
    { name: "Coordinadora", guides: 40, returned: 0, rate: 0 },
  ]);
  assert.equal(carrierReturns({}), undefined);
});
