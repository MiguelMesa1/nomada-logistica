import { logisticsQuestionMonth } from "./logistics-assistant.ts";
import { addDays } from "./format.ts";
import { readReportPlan, type ReportType } from "./logybot-reports.ts";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim();
const dateWords = /\b(hoy|ayer|este mes|mes actual|mes pasado|mes anterior|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de (20\d{2}))?\b|\b20\d{2}-\d{2}-\d{2}\b/g;
const nouns: [ReportType, RegExp][] = [
  ["abiertas", /\b(?:guias? )?(?:en transito|en reparto|en novedad|pendientes? de retiro(?: en oficina)?)\b/],
  ["tasa", /\btasa (?:oficial )?de devolucion(?:es)?\b/],
  ["relaciones", /\brelaciones? de despacho\b|\brelacion de despacho\b/],
  ["errores", /\b(?:errores?|fallos?|fallas?) de (?:empaque|bodega)\b/],
  ["novedades", /\bnovedad(?:es)?(?: pendientes?)?\b/], ["pqrs", /\b(?:casos? )?(?:pqrs|movimientos? trans)\b/],
  ["cambios", /\bcambios?(?: de producto)?\b/], ["devueltas", /(?<!tasa de )(?<!tasa oficial de )\b(?:guias? )?(?:devueltas?|devoluciones)\b/],
  ["entregas", /\b(?:guias? |pedidos? )?(?:entregas|entregad[oa]s?|entregamos|entregaron)\b/],
  ["creadas", /\b(?:guias? )?(?:cread[oa]s?|generad[oa]s?|creamos|generamos)\b/],
  ["despachadas", /\b(?:guias? |pedidos? )?(?:salieron|despachamos|despachad[oa]s?|despacharon)\b/],
  ["envios", /\b(?:envios|enviamos|enviaron|enviad[oa]s?)\b/],
];

export function simpleReport(question: string, today: string, previous = "") {
  let text = fold(question);
  if (previous && /^y (?:hoy|ayer|este mes|el mes pasado|en \w+(?: de 20\d\d)?)$/.test(text)) {
    const base = fold(previous);
    if (Array.from(base.matchAll(dateWords)).length === 1) text = base.replace(dateWords, text.slice(2).replace(/^en /,""));
  }
  const found = nouns.filter(([,pattern]) => pattern.test(text));
  if (found.length !== 1) return null;
  const [tipo, pattern] = found[0];
  const dates = [...text.matchAll(dateWords)];
  if (dates.length > 1 || (!dates.length && tipo !== "abiertas" && tipo !== "tasa")) return null;
  const date = dates[0]?.[0] ?? (tipo === "tasa" ? "mes pasado" : "hoy");
  let desde = today, hasta = today;
  if (date === "ayer") desde = hasta = addDays(today,-1);
  else if (/^20\d\d-/.test(date)) desde = hasta = date;
  else if (date !== "hoy") {
    const month = /mes (?:anterior|pasado)/.test(date) ? addDays(today.slice(0,7)+"-01",-1).slice(0,7) : logisticsQuestionMonth(date,today);
    if (!month) return null;
    desde = month+"-01";
    hasta = month === today.slice(0,7) ? today : new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
  }
  let rest = text.replace(dateWords," ").replace(pattern," ");
  const group = /\bpor (ciudad|transportadora|estado|motivo|ruta)\b/.exec(rest);
  if (group) rest = rest.replace(group[0]," ");
  let ciudad = "", transportadora = "";
  const cityMatch = /\b(?:a|hacia|para|en) (bogota(?: d c)?|soacha|medellin|cali|barranquilla|cartagena|bucaramanga|pereira)\b/.exec(rest);
  if (cityMatch) { ciudad = cityMatch[1]; rest = rest.replace(cityMatch[0]," "); }
  const carrierMatch = /\b(?:con|por|de) (tcc|coordinadora|inter ?rapidisimo|servientrega|envia|domina)\b/.exec(rest);
  if (carrierMatch) { transportadora = carrierMatch[1]; rest = rest.replace(carrierMatch[0]," "); }
  const estado = tipo !== "abiertas" ? "" : text.includes("en transito") ? "En tránsito" :
    text.includes("en reparto") ? "En reparto" : text.includes("en novedad") ? "Novedad" : "Disponible para retiro en oficina";
  rest = rest.replace(/\b(?:cuant[oa]s?|cuenta|muestra|dime|hubo|hubieron|tuvimos|tenemos|hay|se|las|los|la|el|en|de|del|durante|total|guias|pedidos|registrados|registradas|cual|es|fue|estan|por favor)\b/g," ").trim();
  if (rest) return null;
  return readReportPlan({tipo,desde,hasta,grupo:group?.[1] || "", ciudad,transportadora,estado,motivo:"",ruta:""},today);
}

export function logybotClarification(question: string) {
  const text = fold(question);
  if (/^(?:hola|buenos dias|buenas tardes|buenas noches|buenas|hey)(?: logybot)?$/.test(text)) {
    return "¡Hola! Puedes preguntarme por una guía, por los despachos de un período o por cómo hacer una gestión en Nómada.";
  }
  if (/\b(?:como|donde|pasos para|que significa)\b/.test(text)) {
    return "¿En qué módulo necesitas ayuda? Por ejemplo, puedes preguntar «¿Cómo registro un retiro en oficina?» o «¿Dónde veo las tareas completadas?».";
  }
  const metrics = nouns.filter(([, pattern]) => pattern.test(text));
  if (metrics.length !== 1) return "Puedo consultar una guía, explicar un procedimiento o buscar un indicador de logística. Indica qué quieres consultar. Por ejemplo, «Entregas de ayer por transportadora».";
  const metric = metrics[0][0];
  if (metric === "abiertas") return "Puedo consultar el estado actual de guías en tránsito, reparto, novedad o retiro en oficina. Indica cuál quieres ver.";
  if (metric === "tasa") return "Para consultar la tasa oficial de devoluciones indica el mes que necesitas. Por ejemplo, «Tasa de devolución de noviembre».";
  const hasDate = [...text.matchAll(dateWords)].length > 0;
  const example = metrics[0][1].exec(text)?.[0] ?? "guías";
  return hasDate ? `Entendí que preguntas por ${example}, pero algún filtro quedó sin identificar. Prueba con una sola métrica, un período y, si aplica, una ciudad o transportadora.`
    : `¿De qué día o mes quieres consultar ${example}? Por ejemplo, «${example} de ayer».`;
}
