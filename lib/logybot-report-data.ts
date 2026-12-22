import { assistantDispatchRows, assistantGuideRows, assistantNovelties, assistantOrderRows, assistantRelations, monthlyCarrierGuides, openCarrierGuides, returnIndicator } from "./effi-insights";
import { monitoredStates } from "./carrier-metrics";
import { guideDispatchDate, guideRemissionNumber, guideStatus } from "./logistics";
import { logisticsData, reportWorkStates } from "./logistics-store";
import { formatReport, noveltyReportStates, uniqueOrderRows, type ReportPlan, type ReportRow } from "./logybot-reports";
import { demo } from "./store";

export async function answerReport(plan: ReportPlan) {
  const { tipo, desde, hasta } = plan;
  if (tipo === "errores" || tipo === "pqrs" || tipo === "cambios")
    return formatReport(plan, await reportWorkStates(tipo, desde, hasta), demo ? "Demostración" : "Registros internos de Nómada");
  if (tipo === "tasa") {
    if (demo) return "La demostración no contiene el indicador oficial de devoluciones de Effi.";
    const data = await returnIndicator(desde,hasta);
    return "Tasa oficial de devolución: " + data.rate.toLocaleString("es-CO") + " %. " + data.returned + " devoluciones de " + data.guides +
      " guías. Período: " + desde + " al " + hasta + ". Fuente: Effi." + (data.stale ? " Effi marca este corte como desactualizado." : "");
  }
  let rows: ReportRow[];
  if (demo) {
    if (tipo === "novedades" && plan.estado && noveltyReportStates[plan.estado] !== "1")
      return "La demostración no incluye historial de novedades en el estado «" + plan.estado + "».";
    const { guides } = await logisticsData([], { guides: true });
    const inRange = (d: string) => d >= desde && d <= hasta;
    const selected = guides.filter((g) => {
      if (!g.active) return false;
      if (tipo === "abiertas") return monitoredStates.includes(g.state);
      if (tipo === "entregas" || tipo === "devueltas") return g.state === (tipo === "entregas" ? "4" : "5") && inRange(g.final);
      if (tipo === "relaciones") return Boolean(g.relation) && inRange(guideDispatchDate(g));
      if (tipo === "despachadas") return inRange(guideDispatchDate(g));
      if (tipo === "novedades") return g.state === "3" && inRange(g.created.slice(0,10));
      return inRange(tipo === "creadas" || tipo === "pedidos" ? g.created.slice(0,10) : g.shipped);
    });
    if (tipo === "relaciones") {
      const relations = new Map<string, ReportRow>();
      for (const g of selected) {
        const row = relations.get(g.relation) ?? { ruta: g.city, documentos: 0 };
        row.documentos = (row.documentos ?? 0) + 1;
        relations.set(g.relation,row);
      }
      rows = [...relations.values()];
    } else if (tipo === "pedidos") rows = uniqueOrderRows(selected.flatMap((g) => {
      const remission = guideRemissionNumber(g);
      return remission ? [{ key: g.id.split(":").slice(0, 2).join(":") + ":" + remission, created: g.created,
        ciudad: g.city, transportadora: g.carrier }] : [];
    }));
    else rows = selected.map((g) => ({ ciudad:g.city, transportadora:g.carrier, estado:guideStatus[g.state] || g.status,
      motivo: tipo === "novedades" ? "Confirmación de dirección" : undefined }));
  } else if (tipo === "abiertas") rows = (await openCarrierGuides(hasta)).map((g) => ({ ciudad:g.city,transportadora:g.carrier,estado:guideStatus[g.state] }));
  else if (tipo === "envios") rows = (await monthlyCarrierGuides(desde,hasta)).map((g) => ({ciudad:g.city,transportadora:g.carrier,estado:guideStatus[g.state]}));
  else if (tipo === "despachadas") rows = await assistantDispatchRows(desde,hasta);
  else if (tipo === "pedidos") rows = await assistantOrderRows(desde,hasta);
  else if (tipo === "novedades") {
    const states = plan.grupo === "estado" && !plan.estado ? Object.entries(noveltyReportStates) :
      [[plan.estado || "Pendiente de solución", noveltyReportStates[plan.estado] ?? "1"]];
    const grouped = await Promise.all(states.map(async ([estado, id]) =>
      (await assistantNovelties(desde, hasta, id)).map((row) => ({ ...row, estado }))));
    rows = grouped.flat();
  } else if (tipo === "relaciones") rows = await assistantRelations(desde,hasta);
  else rows = await assistantGuideRows(tipo,desde,hasta);
  return formatReport(plan, rows, demo ? "Demostración" : "Effi");
}
