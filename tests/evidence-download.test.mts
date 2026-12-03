import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";
import type { LogisticsRole } from "../lib/logistics.ts";
import { downloadEvidence, getEvidence, logisticsProfile, pdfContent } from "./fixtures/evidence-download.mts";

const simulatedModules = new Set(["@/lib/logistics-auth", "@/lib/logistics-store", "@/lib/evidence-storage"]);
const fixtureUrl = new URL("./fixtures/evidence-download.mts", import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (simulatedModules.has(specifier)) return { url: fixtureUrl, shortCircuit: true };
    const resolved = specifier.startsWith("@/lib/") ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier;
    return nextResolve(resolved, context);
  },
});
const { GET } = await import("../app/api/logistica/evidencia/route.ts").finally(() => hooks.deregister());

const workerId = "00000000-0000-4000-8000-000000000001";
const colleagueId = "00000000-0000-4000-8000-000000000002";
const evidenceId = "00000000-0000-4000-8000-000000000003";
const task = { type: "tareas", assigned: workerId, review: "Bodega", content_type: "application/pdf", object_key: "fixtures/task.pdf" };
const request = () => new Request(`http://localhost/api/logistica/evidencia?id=${evidenceId}`);

function signInAs(role: LogisticsRole) {
  logisticsProfile.mock.mockImplementation(async () => ({ id: workerId, name: "Cuenta de prueba", role, active: true }));
}

async function assertDenied(status: number) {
  const response = await GET(request());
  assert.equal(response.status, status);
  assert.equal(await response.text(), "");
  assert.equal(downloadEvidence.mock.callCount(), 0);
}

beforeEach(() => {
  logisticsProfile.mock.mockImplementation(async () => null);
  getEvidence.mock.mockImplementation(async (id) => id === evidenceId ? task : null);
  downloadEvidence.mock.resetCalls();
});

test("Una solicitud sin sesión no recibe la evidencia aunque conozca el identificador", async () => {
  await assertDenied(401);
});

test("Bodega descarga las evidencias de una tarea propia o compartida como adjuntos privados", async () => {
  signInAs("bodega");
  for (const record of [task, { ...task, assigned: "Joan" }]) {
    getEvidence.mock.mockImplementation(async () => record);
    const response = await GET(request());
    assert.equal(response.status, 200);
    assert.equal(await response.text(), pdfContent);
    assert.match(response.headers.get("Content-Disposition") ?? "", /^attachment\b/i);
    assert.match(response.headers.get("Cache-Control") ?? "", /\bno-store\b/i);
  }
});

test("Bodega no descarga la evidencia privada de otra persona aunque conozca el identificador", async () => {
  signInAs("bodega");
  getEvidence.mock.mockImplementation(async () => ({ ...task, assigned: colleagueId }));
  await assertDenied(404);
});

test("Un nombre de responsable de Bodega no vuelve compartida una tarea de otra área", async () => {
  signInAs("bodega");
  getEvidence.mock.mockImplementation(async () => ({ ...task, assigned: "Joan", review: "PQRS" }));
  await assertDenied(404);
});

test("La evidencia de un evento PQRS requiere acceso al módulo PQRS", async () => {
  getEvidence.mock.mockImplementation(async () => ({ ...task, type: "event:pqrs" }));
  signInAs("bodega");
  await assertDenied(404);

  signInAs("pqrs");
  const response = await GET(request());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), pdfContent);
});
