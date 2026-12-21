import assert from "node:assert/strict";
import { test } from "node:test";
import { effiRecipient, formatEffiGuideDetail, guidePackageFromEffi, selectEffiGuide, selectEffiRemissionPackage } from "../lib/effi-guide-detail.ts";
import { inferLogisticsTopic, logisticsOnlyReply, logisticsQuestionMonth, logybotProcedure, logybotProcedureAnswer, readLogybotAnswer } from "../lib/logistics-assistant.ts";
import { logybotClarification, simpleReport } from "../lib/logybot-simple-report.ts";

test("Logybot distingue procedimientos, devoluciones y aclaraciones sin depender del modelo externo", () => {
  assert.equal(logybotProcedure("¿Dónde veo las tareas completadas?"), "tareas");
  assert.equal(logybotProcedure("¿Cómo registro una guía en oficina?"), "oficina");
  assert.equal(logybotProcedure("¿Cuántas devoluciones hubo ayer?"), null);
  assert.equal(logybotProcedure("¿Cómo gestiono una novedad?"), "novedades");
  assert.match(logybotProcedureAnswer("novedades", "¿Cómo gestiono una novedad?"), /descripción obligatoria/);
  const today = "2026-12-04";
  const devoluciones = simpleReport("¿Cuántas devoluciones hubo ayer?", today);
  assert.equal(typeof devoluciones === "object" && devoluciones?.tipo, "devueltas");
  assert.match(logybotClarification("¿Cuántas novedades hay?"), /día o mes.*novedades/);
  assert.match(logybotClarification("¿Y la tasa de devolución?"), /tasa oficial/);
  assert.notEqual(logybotClarification("Hola"), logybotClarification("¿Cuántas novedades hay?"));
});

test("La ficha de oficina recupera los celulares disponibles sin completar un segundo faltante", () => {
  assert.deepEqual(effiRecipient({ nombre_destinatario: " Prueba ", telefonos_destinatario: "300 000 0012 / +57 301 000 0013" }), {
    name: "Prueba", phone: "300 000 0012", secondPhone: "+57 301 000 0013",
  });
  assert.deepEqual(effiRecipient({ telefonos_destinatario: "3000000012, 3000000012; 0" }), { name: "", phone: "3000000012", secondPhone: "" });
  assert.equal(effiRecipient({ telefonos_destinatario: "3000000012 3010000013" }).secondPhone, "3010000013");
});

test("El paquete muestra el destinatario y los artículos de la remisión exacta sin exponer precios", () => {
  const row = { nombre_destinatario: "Cliente de prueba", contenido: "Repuestos", t_trans_ref: "4", sucursal_ref: "2", id_ref: "31", prefijo_ref: "RM" };
  const info = guidePackageFromEffi(row);
  assert.deepEqual(info, { recipient: "Cliente de prueba", content: "Repuestos", remission: { branch: "2", id: "31", prefix: "RM", number: "RM-31" } });
  assert.equal(guidePackageFromEffi({ ...row, t_trans_ref: "1" }).remission, null);
  const reference = info.remission!;
  const remission = { sucursal: "2", id: "31", prefijo: "RM", id_transaccion: "RM-31", nombre_cliente: "Comprador", lista_detalles: [{ descripcion: "Kit", referencia: "K-1", cantidad: "2.00", p_venta: "100000" }] };
  assert.deepEqual(selectEffiRemissionPackage([remission], 1, "17", reference), {
    number: "RM-31", customer: "Comprador", items: [{ description: "Kit", reference: "K-1", quantity: "2.00" }],
  });
  assert.equal(selectEffiRemissionPackage([{ ...remission, sucursal: "3" }], 1, "17", reference), null);
  assert.equal(selectEffiRemissionPackage([{ ...remission, empresa: "18" }], 1, "17", reference), null);
  assert.equal(selectEffiRemissionPackage([remission], 2, "17", reference), null);
});

test("Logybot muestra una respuesta fija para preguntas fuera de logística", () => {
  const candidate = JSON.stringify({ scope: "fuera_de_alcance", answer: "Información ajena a la logística" });
  assert.equal(readLogybotAnswer(candidate), logisticsOnlyReply);
});

test("Logybot requiere una respuesta logística válida antes de mostrar el texto", () => {
  assert.equal(readLogybotAnswer("Texto sin clasificación"), null);
  assert.equal(readLogybotAnswer('{"answer":"Sin alcance"}'), null);
  assert.equal(readLogybotAnswer('{"scope":"logistica","answer":" " }'), null);
  assert.equal(readLogybotAnswer('{"scope":"logistica","answer":"Consulta las novedades abiertas."}'), "Consulta las novedades abiertas.");
});

test("Logybot distingue preguntas sobre indicadores y sobre cómo consultar un módulo", () => {
  assert.equal(inferLogisticsTopic("¿Cuántas novedades pendientes hay?").id, "novedades");
  assert.equal(inferLogisticsTopic("¿Cómo reviso una novedad de entrega?").id, "procedimientos");
  assert.equal(inferLogisticsTopic("¿Cuál fue la tasa de devolución de octubre?").id, "devoluciones");
  assert.equal(inferLogisticsTopic("¿Cuántas relaciones de despacho hay?").module, "guias");
});

test("Logybot consulta la guía exacta antes de clasificar una pregunta de devoluciones", () => {
  const id = "240001234567";
  for (const question of [
    "dame info dame info sobre esta guia " + id,
    "¿La guía de transporte número " + id + " está en devolución?",
    "Guía: " + id,
    id,
  ]) {
    const topic = inferLogisticsTopic(question);
    assert.equal(topic.id, "guia");
    assert.equal(topic.module, "seguimiento");
    assert.equal("number" in topic && topic.number, id);
  }
  assert.equal(inferLogisticsTopic("¿Cuál fue la tasa de devolución de octubre?").id, "devoluciones");
});

test("La respuesta de Effi exige la guía exacta de la empresa y usa campos operativos", () => {
  const id = "240001234567";
  const row = {
    empresa: 17, guia: id, estado_efficommerce: "Devolución a origen", estado: "Devolución ratificada",
    fecha_trans: "2026-11-20 16:48:05", divisa: "COP", valor_recaudo: "67000.00", recaudo: "1",
    nombre_destinatario: "Nombre privado de prueba", dni_destinatario: "Documento privado de prueba",
    url_guia_transportadora: "https://example.com/archivo-privado.pdf",
  };
  assert.equal(selectEffiGuide([], 0, "17", id), null);
  assert.throws(() => selectEffiGuide([row], 1, "18", id));
  assert.throws(() => selectEffiGuide([row], 1, "17", "240009999999"));
  assert.throws(() => selectEffiGuide([row, row], 2, "17", id));
  assert.equal(selectEffiGuide([row], 1, "17", id), row);
  const answer = formatEffiGuideDetail(id, row);
  assert.match(answer, /Devolución a origen/);
  assert.match(answer, /Devolución ratificada/);
  assert.match(answer, /2026-11-20 16:48/);
  assert.match(answer, /Recaudo contraentrega · 67\.000 COP/);
  assert.doesNotMatch(answer, /Nombre privado|Documento privado|archivo-privado/);
});

test("Logybot interpreta meses escritos y conserva el último mes cerrado como opción inicial", () => {
  const today = "2026-11-26";
  assert.equal(logisticsQuestionMonth("Devoluciones en octubre", today), "2026-10");
  assert.equal(logisticsQuestionMonth("Diciembre", today), "2025-12");
  assert.equal(logisticsQuestionMonth("De este mes", today), "2026-11");
  assert.equal(logisticsQuestionMonth("De setiembre de 2025", today), "2025-09");
  assert.equal(logisticsQuestionMonth("De 2026-08", today), "2026-08");
  assert.equal(logisticsQuestionMonth("Del mes pasado", today), "");
});

test("Logybot entiende la pregunta del turno sobre Bogotá y respeta destino y mes", async () => {
  const { localDispatchQuestion } = await import("../lib/logistics-assistant.ts");
  for (const question of ["cuantos bogota salieron en octubre", "¿Cuántas guías enviamos a Bogotá en octubre de 2026?"]) {
    assert.equal(inferLogisticsTopic(question).id, "despachosLocales");
    assert.deepEqual(localDispatchQuestion(question, "2026-11-30"), { city: "Bogotá", period: "2026-10" });
  }
  assert.deepEqual(localDispatchQuestion("Cuántos envíos a Soacha el mes pasado", "2026-01-02"), { city: "Soacha", period: "2025-12" });
  for (const question of ["cuántos salieron desde Bogotá en octubre", "cuántos Bogotá y Soacha salieron en octubre",
    "cuántos Bogotá salieron en octubre por TCC", "cuántas guías salieron a Bogotá", "cuántos Bogotá salieron el 2 de octubre"]) {
    assert.ok(localDispatchQuestion(question, "2026-11-30").clarification);
  }
});

test("El conteo mensual separa destinos y solo confirma una lectura completa de Effi", async () => {
  const { localDispatchTotals } = await import("../lib/effi-local-dispatch.ts");
  const original = process.env.EFFI_API_KEY;
  process.env.EFFI_API_KEY = "test";
  try {
    const row = { empresa: "7", sucursal: "1", id: "1", vigente: "1", fecha_envio: "2026-10-01", nombre_ciudad_destinatario: "BOGOTA D.C." };
    const pages = [[row, { ...row, id: "2", fecha_envio: "2026-09-30" }], [
      { ...row, id: "3", nombre_ciudad_destinatario: "Soacha", fecha_envio: "2026-10-31" }, { ...row, id: "4", vigente: "0" },
      { ...row, id: "5", empresa: "9" }, { ...row, id: "6", nombre_ciudad_destinatario: "Bogotana" }]];
    const request = (total: number) => async (url: RequestInfo | URL) => {
      const page = Number(new URL(String(url)).searchParams.get("pagina"));
      return Response.json({ ok: true, data: pages[page - 1], paginacion: { pagina: page, total, total_paginas: 2 } });
    };
    assert.deepEqual(await localDispatchTotals("2026-10-01", "2026-10-31", "7", request(6)), { "Bogotá": 1, Soacha: 1 });
    await assert.rejects(localDispatchTotals("2026-10-01", "2026-10-31", "7", request(8)), /incompleta/);
  } finally {
    if (original === undefined) delete process.env.EFFI_API_KEY;
    else process.env.EFFI_API_KEY = original;
  }
});
