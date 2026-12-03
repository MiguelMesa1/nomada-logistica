import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { prepareEvidence } from "../lib/evidence.ts";
import { evidenceMaxBytes } from "../lib/evidence-limits.ts";

test("Admite un PDF de 5 MB intacto y rechaza un archivo un byte mayor", async () => {
  const pdf = new Uint8Array(evidenceMaxBytes);
  pdf.set(new TextEncoder().encode("%PDF-1.7"));
  const file = new File([pdf], "evidencia.pdf", { type: "application/pdf" });
  const result = await prepareEvidence(file);
  assert.equal(result?.content_type, "application/pdf");
  assert(result?.content.equals(pdf));
  assert.equal(await prepareEvidence(new File([file, "x"], "exceso.pdf", { type: "application/pdf" })), null);
});

test("Comprime JPEG grandes y conserva un tamaño útil para leer el detalle", async () => {
  const pixels = { create: { width: 3200, height: 2400, channels: 3 as const, background: "#4b554e" } };
  const jpg = await sharp(pixels).jpeg({ quality: 100 }).toBuffer();
  const evidence = await prepareEvidence(new File([Uint8Array.from(jpg)], "foto.jpg", { type: "image/jpeg" }));
  assert.equal(evidence?.content_type, "image/webp");
  assert(evidence.content.length < jpg.length);
  const { width, height } = await sharp(evidence.content).metadata();
  assert.deepEqual([width, height], [2400, 1800]);
});

test("Rechaza fotos inválidas incluso si sus primeros bytes parecen correctos", async () => {
  const fake = new File([new Uint8Array([255, 216, 255, 0, 0])], "invalida.jpg", { type: "image/jpeg" });
  assert.equal(await prepareEvidence(fake), null);
});
