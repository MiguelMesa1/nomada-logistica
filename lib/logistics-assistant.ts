import type { Module } from "./logistics";

const logisticsTopics = {
  procedimientos: { id: "procedimientos", label: "Procedimientos de Nómada", module: "asistente" },
  guia: { id: "guia", label: "Consulta de guía en Effi", module: "seguimiento" },
  devoluciones: { id: "devoluciones", label: "Tasa oficial de devolución", module: "devoluciones" },
  novedades: { id: "novedades", label: "Novedades pendientes", module: "novedades" },
  despachosLocales: { id: "despachosLocales", label: "Guías despachadas por destino", module: "guias" },
  despachos: { id: "despachos", label: "Relaciones de despacho", module: "guias" },
} as const satisfies Record<string, { id: string; label: string; module: Module }>;

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const procedureTopics = {
  alertas: /\b(?:alertas?|sin movimiento|entregas? vencidas?)\b/,
  pqrs: /\b(?:pqrs|movimientos? trans|radicados?)\b/,
  errores: /\b(?:errores? de (?:empaque|bodega))\b/,
  oficina: /\b(?:oficina|retiros?)\b/,
  tareas: /\b(?:tareas?|tablero de tareas)\b/,
  mapa: /\b(?:mapa|plano|estantes?|estanterias?)\b/,
  insumos: /\b(?:insumos?|inventario|existencias)\b/,
  cambios: /\b(?:cambios?(?: de producto)?)\b/,
  seguimiento: /\b(?:guias?|rastreo|seguimiento|expediente)\b/,
  destinos: /\b(?:destinos?|contra ?entrega|recaudo|cobertura)\b/,
  novedades: /\b(?:novedad(?:es)?|incidencias?)\b/,
  devoluciones: /\b(?:devolucion(?:es)?|devueltas?)\b/,
  guias: /\b(?:despachos?|envios?)\b/,
} satisfies Partial<Record<Module, RegExp>>;

export function logybotProcedure(question: string) {
  const text = plain(question);
  if (!/\b(?:como(?!\s+(?:va|vamos|estamos)\b)|donde|en que (?:parte|modulo)|pasos para|que significa|para que sirve|diferencia)\b/.test(text)) return null;
  const matches = (Object.keys(procedureTopics) as (keyof typeof procedureTopics)[]).filter((module) => procedureTopics[module].test(text));
  return matches.find((module) => module !== "seguimiento") ?? matches[0] ?? null;
}

export function logybotProcedureAnswer(module: keyof typeof logisticsProcedures, question: string) {
  const text = plain(question);
  if (module === "alertas" && /\bdiferencia\b/.test(text))
    return "Sin movimiento mide cuánto lleva una guía sin actividad en Effi. Entregas vencidas identifica las guías cuya fecha de entrega ya pasó. Una guía puede aparecer en ambas bandejas.";
  if (module === "novedades" && /\b(?:gestion\w*|solucion\w*|estado|resolver|enviar)\b/.test(text))
    return "En Novedades Effi, abre Revisar novedad y busca Gestionar en Effi. Elige una solución disponible y escribe la descripción obligatoria. Si es una reentrega, completa fecha, destinatario, dirección y teléfonos. El estado se actualiza con la confirmación de Effi.";
  if (module === "tareas" && /\b(?:completadas?|historial|terminadas?)\b/.test(text))
    return "En Tareas diarias, las tarjetas terminadas se ven en la columna Completadas durante el día en que se terminan y hasta su vencimiento. Después aparecen en la sección Completadas, junto a Tablero, con su fecha de finalización.";
  return logisticsProcedures[module];
}

export function inferLogisticsTopic(question: string) {
  const text = plain(question);
  const guide = /^\s*(\d{8,20})\s*[?.!]?\s*$/.exec(text)?.[1] ??
    /\bguia\b\s*(?:de (?:transporte|devolucion)\s+)?(?:(?:numero|nro\.?|n[°º])\s*)?[#:.=-]?\s*(\d{6,20})(?![\w-])/.exec(text)?.[1];
  if (guide) return { ...logisticsTopics.guia, number: guide };
  const instructions = /\b(?:como (?:consulto|puedo|veo|reviso|funciona|se consulta|se calcula)|donde|pasos para|que significa)\b/.test(text);
  if (!instructions && /\b(?:devolucion(?:es)?|devuelt[oa]s?)\b/.test(text)) return logisticsTopics.devoluciones;
  if (!instructions && /\bnovedad(?:es)?\b/.test(text)) return logisticsTopics.novedades;
  if (!instructions && /\b(?:relaci(?:on|ones) (?:de )?despacho|despachos vigentes)\b/.test(text)) return logisticsTopics.despachos;
  if (!instructions && /\b(?:cuant[oa]s?|cantidad|total|numero)\b/.test(text) &&
    /\b(?:salieron|salio|despach\w*|enviamos|enviaron|enviad[oa]s?|envios|mandamos)\b/.test(text) &&
    /\b(?:bogota|soacha|guias?|envios?|pedidos?|despachos?)\b/.test(text)) return logisticsTopics.despachosLocales;
  return logisticsTopics.procedimientos;
}

const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const monthPattern = new RegExp(`\\b(${months.join("|")}|setiembre)(?:\\s+(?:de\\s+)?(20\\d{2}))?\\b`);

export function logisticsQuestionMonth(question: string, today: string) {
  const text = plain(question);
  const explicit = /\b(20\d{2}-(?:0[1-9]|1[0-2]))\b/.exec(text)?.[1];
  if (explicit) return explicit;
  if (/\b(?:este mes|mes actual|en lo que va del mes)\b/.test(text)) return today.slice(0, 7);
  const named = monthPattern.exec(text);
  if (!named) return "";
  const month = months.indexOf(named[1] === "setiembre" ? "septiembre" : named[1]) + 1;
  const year = Number(today.slice(0, 4)) - Number(month > Number(today.slice(5, 7)));
  return (named[2] || String(year)) + "-" + String(month).padStart(2, "0");
}

export function localDispatchQuestion(question: string, today: string) {
  const text = plain(question);
  const destinations = text.match(/\b(?:bogota|soacha)\b/g) ?? [];
  const city = destinations[0] === "bogota" ? "Bogotá" : "Soacha";
  const previous = /\bmes (?:pasado|anterior)\b/;
  const period = previous.test(text)
    ? new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, 0)).toISOString().slice(0, 7)
    : logisticsQuestionMonth(text, today);
  // A count is safe only when every qualifier belongs to this destination/month query.
  const periodPattern = new RegExp(monthPattern.source + "|\\b20\\d{2}-(?:0[1-9]|1[0-2])\\b|\\b(?:este mes|mes actual|mes pasado|mes anterior|en lo que va del mes)\\b", "g");
  const periods = text.match(periodPattern);
  const rest = text.replace(periodPattern, " ")
    .replace(/\b(?:bogota|soacha|d\.?\s*c\.?|cuant[oa]s?|cantidad|numero|total|de|que|cual|fue|el|la|las|los|se|hubo|para|hacia|a|con|destino|en|del|mes|guias?|envios?|pedidos?|despachos?|salieron|salio|despachamos|despacharon|despachad[oa]s?|enviamos|enviaron|enviad[oa]s?|mandamos|por favor|dime)\b/g, " ")
    .replace(/[.,¿?¡!\s]/g, "");
  if (destinations.length !== 1 || (periods?.length ?? 0) > 1 || rest || /\b(?:desde|de)\s+(?:bogota|soacha)\b/.test(text))
    return { clarification: "Puedo contar guías enviadas a Bogotá o a Soacha por mes. Indica un solo destino y mes, por ejemplo «¿Cuántas guías salieron para Bogotá en octubre?»." } as const;
  if (!period) return { clarification: "¿De qué mes quieres el total para " + city + "? Repite el destino junto al mes, por ejemplo «Cuántos envíos a " + city + " en octubre»." } as const;
  if (period < "2020-01" || period > today.slice(0, 7))
    return { clarification: "Indica un mes entre enero de 2020 y el mes actual." } as const;
  return { city, period } as const;
}

export const logisticsOnlyReply = "Solo puedo ayudarte con consultas de logística de Nómada.";

export const logybotReplyFormat = {
  type: "json_schema", name: "logybot_reply", strict: true,
  schema: {
    type: "object", additionalProperties: false, required: ["scope", "answer"],
    properties: {
      scope: { type: "string", enum: ["logistica", "fuera_de_alcance"] },
      answer: { type: "string" },
    },
  },
} as const;

export function readLogybotAnswer(text: string): string | null {
  try {
    const reply: { scope?: unknown; answer?: unknown } | null = JSON.parse(text);
    if (reply?.scope === "fuera_de_alcance") return logisticsOnlyReply;
    if (reply?.scope !== "logistica" || typeof reply.answer !== "string") return null;
    return reply.answer.trim().slice(0, 5000) || null;
  } catch {
    return null;
  }
}

export const logisticsProcedures = {
  alertas: "Guías sin movimiento ordena guías abiertas por días sin actividad en Effi. Se puede abrir el caso existente de Movimientos trans o iniciar uno. Administración ajusta el umbral por transportadora.",
  pqrs: "Movimientos trans permite tomar un caso, registrar actuaciones, adjuntar evidencia y consultar su historial.",
  errores: "Errores de empaque muestra fallos de bodega derivados de cambios registrados. Las novedades de transportadora y las devoluciones se consultan por separado.",
  oficina: "En Retiros en oficina, filtra los pendientes por guía, destino o transportadora y abre Revisar retiro. Las gestiones tomadas aparecen en Gestiones activas y las cerradas en Finalizadas.",
  tareas: "Abre Tareas y elige Nueva tarea para registrarla. En Detalle e historial puedes cambiar el estado con Mover. Si la marcas como Completada, queda en la pestaña Completadas con sus notas.",
  mapa: "El mapa permite buscar un producto. Administración puede editar la zona y su lista de productos.",
  insumos: "En Insumos registra el movimiento, la cantidad y el motivo.",
  cambios: "Al guardar un cambio con motivo Error de bodega se crea automáticamente un error de empaque.",
  seguimiento: "Busca el número de guía para abrir su expediente y la línea de tiempo de Effi.",
  destinos: "Busca el municipio. Bogotá es el origen inicial y el origen de Coordinadora. Las tarjetas muestran las guías entregadas sobre las enviadas por transportadora en los últimos tres meses sincronizados de Effi, desde todos los orígenes.",
  novedades: "Abre Novedades Effi y selecciona Revisar novedad para tomar la gestión y registrar la solución. Usa Registrar nuevo caso si necesitas crear una novedad manual. Los casos de Novedades se gestionan en ese panel.",
  devoluciones: "Devoluciones muestra el porcentaje oficial del bloque logística de Effi. Selecciona el mes, que se informa con el número de guías Effi y devoluciones.",
  guias: "Tablero de guías separa las guías creadas, despachadas y pendientes. La relación de despacho identifica los documentos empacados que salen de bodega. El tablero usa la relación para salidas nacionales y la fecha de envío para Bogotá y Soacha.",
} satisfies Partial<Record<Module, string>>;
