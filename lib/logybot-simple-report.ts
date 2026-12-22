import { logisticsQuestionMonth } from "./logistics-assistant.ts";
import { addDays } from "./format.ts";
import { readReportPlan, type ReportType } from "./logybot-reports.ts";

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[¿?¡!.,]/g," ").replace(/\s+/g," ").trim();
const dateWords = /\b(?:desde 20\d{2}-\d{2}-\d{2} hasta 20\d{2}-\d{2}-\d{2}|entre 20\d{2}-\d{2}-\d{2} y 20\d{2}-\d{2}-\d{2}|del 20\d{2}-\d{2}-\d{2} al 20\d{2}-\d{2}-\d{2}|(?:ultimos?|ultimas?) \d{1,3} dias|esta semana|semana pasada|semana anterior|en lo que va del mes|este mes|mes actual|mes pasado|mes anterior|anteayer|ayer|hoy|(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)(?: de 20\d{2})?|20\d{2}-(?:0[1-9]|1[0-2])(?:-\d{2})?)\b/g;
const cities = "bogota(?: d c)?|soacha|medellin|cali|barranquilla|cartagena|bucaramanga|pereira|ibague|tunja|neiva|cucuta|manizales|armenia|santa marta|villavicencio|monteria|sincelejo|valledupar|pasto|popayan";
const carriers = "inter ?rapidisimo|envia(?: colvanes)?|coordinadora|servientrega|tcc|domina|swayp|99 minutos|deprisa";
const cityFilter = new RegExp(`\\b(?:a|hacia|para|en|con destino a) (${cities})\\b`);
const carrierFilter = new RegExp(`\\b(?:con|por|de) (${carriers})\\b`);
const groupFilter = /\b(?:por|segun) (ciudad|transportadora|estado|motivo|ruta)\b/;
const noveltyState = /\b(?:pendientes? de aprobacion(?: de solucion)?|por aprobar|solucionad[ao]s?|resuelt[ao]s?|pendientes? de solucion|por resolver|pendientes?)\b/;
const relationPhrase = /\brelaciones? de despacho\b/;
const orders: [ReportType, RegExp] = ["pedidos", /\b(?:pedidos?|orden(?:es)? de venta|remision(?:es)?)\b/];
const nouns: [ReportType, RegExp][] = [
  ["abiertas", /\b(?:guias? )?(?:en transito|en reparto|en novedad|en oficina|pendientes? de retiro(?: en oficina)?|por retirar(?: en oficina)?)\b/],
  ["tasa", /\btasa (?:oficial )?de devolucion(?:es)?\b/],
  ["relaciones", relationPhrase],
  ["errores", /\b(?:errores?|fallos?|fallas?) de (?:empaque|bodega)\b/],
  ["novedades", /\bnovedad(?:es)?\b/], ["pqrs", /\b(?:casos? )?(?:pqrs|movimientos? trans)\b/],
  ["cambios", /\bcambios?(?: de producto)?\b/], ["devueltas", /(?<!tasa de )(?<!tasa oficial de )\b(?:guias? )?(?:devueltas?|devoluciones)\b/],
  ["entregas", /\b(?:guias? |pedidos? )?(?:entregas|entregad[oa]s?|entregamos|entregaron)\b/],
  ["creadas", /\b(?:guias? )?(?:cread[oa]s?|generad[oa]s?|creamos|generamos)\b/],
  ["despachadas", /\b(?:guias? |pedidos? )?(?:salieron|salio|despachos?|despachamos|despachad[oa]s?|despacharon|mandamos)\b/],
  ["envios", /\b(?:envios|enviamos|enviaron|enviad[oa]s?)\b/],
];

function chosenMetrics(text: string) {
  const found = nouns.filter(([type, pattern]) => pattern.test(type === "despachadas" ? text.replace(relationPhrase, "") : text));
  if (!found.length && orders[1].test(text)) return [orders];
  return found.some(([type]) => type === "abiertas") ? found.filter(([type]) => type !== "novedades") : found;
}

export function continueLogisticsQuestion(question: string, previous: string) {
  if (!previous) return question;
  const intro = fold(question).replace(/^y\s+/, "").replace(/^el (mes |dia )/, "$1");
  const base = fold(previous);
  const followGuide = /^(?:que paso|por que|motivo|causa|(?:el )?historial|(?:los )?movimientos|(?:el )?estado|(?:la )?novedad)$/.test(intro);
  const guide = /\bguia(?: (?:numero|nro|no))?\s*[#:=\-]?\s*(\d{6,20})\b/.exec(base)?.[1] ?? (/^\d{8,20}$/.test(base) ? base : "");
  if (followGuide && guide) return intro + " de la guía " + guide;
  if (chosenMetrics(base).length !== 1) return question;
  const period = [...intro.matchAll(dateWords)][0]?.[0];
  if (period && /^(?:en |de )?$/.test(intro.replace(period, ""))) {
    const priorPeriods = [...base.matchAll(dateWords)];
    if (priorPeriods.length === 1) return base.replace(priorPeriods[0][0], period);
    if (!priorPeriods.length) return base + " " + period;
  }
  for (const pattern of [cityFilter, carrierFilter, groupFilter]) {
    const result = pattern.exec(intro);
    if (result?.[0] === intro) return pattern.test(base) ? base.replace(pattern, intro) : base + " " + intro;
  }
  return question;
}

export function simpleReport(question: string, today: string, previous = "") {
  const text = fold(continueLogisticsQuestion(question, previous));
  const found = chosenMetrics(text);
  if (found.length !== 1) return null;
  const [tipo, pattern] = found[0];
  const dates = [...text.matchAll(dateWords)];
  const noveltyFilter = tipo === "novedades" ? noveltyState.exec(text)?.[0] ?? "" : "";
  if (dates.length > 1 || (!dates.length && !["abiertas","tasa"].includes(tipo) && !noveltyFilter)) return null;
  const date = dates[0]?.[0] ?? (tipo === "tasa" ? "mes pasado" : "hoy");
  let desde = today, hasta = today;
  const range = date.match(/20\d{2}-\d{2}-\d{2}/g);
  const days = /^(?:ultimos?|ultimas?) (\d{1,3}) dias$/.exec(date);
  if (!dates.length && tipo === "novedades") desde = addDays(today, -6);
  else if (date === "ayer" || date === "anteayer") desde = hasta = addDays(today, date === "ayer" ? -1 : -2);
  else if (range?.length) { desde = range[0]; hasta = range[1] ?? desde; }
  else if (days) {
    if (+days[1] < 1 || +days[1] > 366) return null;
    desde = addDays(today, 1 - Number(days[1]));
  } else if (date.startsWith("semana ") || date === "esta semana") {
    const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
    desde = date === "esta semana" ? monday : addDays(monday, -7);
    if (date !== "esta semana") hasta = addDays(monday, -1);
  }
  else if (date !== "hoy") {
    const month = /mes (?:anterior|pasado)/.test(date) ? addDays(today.slice(0,7)+"-01",-1).slice(0,7) : logisticsQuestionMonth(date,today);
    if (!month) return null;
    desde = month+"-01";
    hasta = month === today.slice(0,7) ? today : new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
  }
  let rest = text.replace(dateWords," ").replace(pattern," ");
  const group = groupFilter.exec(rest);
  if (group) rest = rest.replace(group[0]," ");
  let ciudad = "", transportadora = "";
  const cityMatch = cityFilter.exec(rest);
  if (cityMatch) { ciudad = cityMatch[1]; rest = rest.replace(cityMatch[0]," "); }
  const carrierMatch = carrierFilter.exec(rest);
  if (carrierMatch) { transportadora = carrierMatch[1]; rest = rest.replace(carrierMatch[0]," "); }
  if (noveltyFilter) rest = rest.replace(noveltyFilter, " ");
  const estado = tipo === "novedades" ? /aprob/.test(noveltyFilter) ? "Pendiente de aprobación" :
    /solucionad|resuelt/.test(noveltyFilter) ? "Solucionada" : "" :
    tipo !== "abiertas" ? "" : text.includes("en transito") ? "En tránsito" :
    text.includes("en reparto") ? "En reparto" : text.includes("en novedad") ? "Novedad" : "Disponible para retiro en oficina";
  rest = rest.replace(/\b(?:cuant[oa]s?|cantidad|numero|cuenta|muestra(?:me)?|dime|hubo|hubieron|tuvimos|tenemos|hay|quedan|quedaron|se|las|los|la|el|en|de|del|durante|total|guias?|pedidos?|registrad[oa]s?|registraron|realizad[oa]s?|realizaron|hicieron|que|cual|es|fue|fueron|estan|actualmente|ahora|al momento|desglosad[oa]s?|agrupad[oa]s?|por favor|me puedes decir|dame)\b/g," ").trim();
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
  if (/\b(?:nomina|impuestos?|politica|receta|chiste)\b/.test(text) && !chosenMetrics(text).length) return "Solo puedo ayudarte con consultas de logística de Nómada.";
  if (/\b(?:guia|rastreo|seguimiento)\b/.test(text) && !chosenMetrics(text).length)
    return "Indica el número de la guía para consultar su estado, historial o motivo de novedad. Por ejemplo, «Historial de la guía 1234567890».";
  const metrics = chosenMetrics(text);
  if (metrics.length !== 1) return "Puedo consultar una guía, explicar un procedimiento o buscar un indicador de logística. Indica qué quieres consultar. Por ejemplo, «Entregas de ayer por transportadora».";
  const metric = metrics[0][0];
  if (metric === "abiertas") return "Puedo consultar el estado actual de guías en tránsito, reparto, novedad o retiro en oficina. Indica cuál quieres ver.";
  if (metric === "tasa") return "Para consultar la tasa oficial de devoluciones indica el mes que necesitas. Por ejemplo, «Tasa de devolución de noviembre».";
  const hasDate = [...text.matchAll(dateWords)].length > 0;
  const example = metrics[0][1].exec(text)?.[0] ?? "guías";
  return hasDate ? `Entendí que preguntas por ${example}. Revisa el período o indícame el filtro de ciudad o transportadora. Por ejemplo, «${example} de ayer por transportadora».`
    : `¿De qué día o mes quieres consultar ${example}? Puedes responder «ayer», «esta semana» o «últimos 7 días».`;
}
