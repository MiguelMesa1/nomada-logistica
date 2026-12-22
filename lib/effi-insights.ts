import { unstable_cache } from "next/cache";
import { guideStatus, isLocalDispatch, type Guide } from "./logistics";
import { localDispatchTotals } from "./effi-local-dispatch";
import { normalizeGuide } from "./logistics-sync";
import { monitoredStates } from "./carrier-metrics";
import { addDays, bogotaDate } from "./format";
import { effiRecipient, formatEffiGuideDetail, guidePackageFromEffi, selectEffiGuide, selectEffiRemissionPackage, type GuidePackageInfo } from "./effi-guide-detail";
import { uniqueOrderRows } from "./logybot-reports";
import { canSolveEffiNovelty, confirmedEffiSolutions, effiSolutionCatalog, normalizeEffiNovelty, normalizeEffiSolution, noveltyId, readEffiSolutionReceipt,
  type EffiNovelty, type effiSolutionPayload } from "./effi-novelty";

import { effiHeaders as headers, fetchReturnIndicator, metric, textValue as string } from "./effi-return-indicator";
export { effiPeriod } from "./effi-return-snapshots";

type Row = Record<string, unknown>;
const effi = "https://effi.com.co";
export const effiTrackingCacheTag = "effi-seguimiento";
export const effiDispatchCacheTag = "effi-despachos";
export const effiNoveltyCacheTag = "effi-novedades";

export const returnIndicator = unstable_cache(fetchReturnIndicator, ["effi-logistica-indicadores-v2"], { revalidate: 300 });

async function getEffi(endpoint: string, params: Record<string, string>, page: number, pageSize = 15, signal = AbortSignal.timeout(12000)) {
  const response = await fetch(effi + "/api/" + endpoint + "?" + new URLSearchParams({
    ...params, pagina: String(page), por_pagina: String(pageSize),
  }), { headers: headers(), signal, redirect: "error", cache: "no-store" });
  if (!response.ok) throw new Error("Effi HTTP " + response.status);
  const body = await response.json();
  if (body.ok !== true || !Array.isArray(body.data)) throw new Error("Effi devolvió una lista inválida");
  const pages = metric(body.paginacion?.total_paginas);
  return { rows: body.data as Row[], pages, total: metric(body.paginacion?.total) };
}

async function listEffi(endpoint: string, params: Record<string, string>, verifyComplete = false) {
  const first = await getEffi(endpoint, params, 1, 100);
  const rows = first.rows;
  for (let start = 2; start <= first.pages; start += 4) {
    const pages = await Promise.all(Array.from({ length: Math.min(4, first.pages - start + 1) }, (_, index) =>
      getEffi(endpoint, params, start + index, 100)));
    if (verifyComplete && pages.some((p) => p.pages !== first.pages || p.total !== first.total)) throw new Error("El listado de Effi cambió");
    rows.push(...pages.flatMap((page) => page.rows));
  }
  if (verifyComplete && rows.length !== first.total) throw new Error("Effi devolvió un listado parcial");
  return rows;
}

const rowKey = (...values: unknown[]) => values.map(string).join(":");
const ownGuide = (row: Row, company: string) => string(row.empresa) === company && string(row.vigente) === "1";

async function reportGuides(params: Record<string, string>, to: string) {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) throw new Error("Falta configurar Effi");
  const rows = await listEffi("guia_transporte", { empresa: company, vigente: "1", desde: "2020-01-01", hasta: to + " 23:59:59", ...params }, true);
  const guides = rows.filter((row) => ownGuide(row, company)).map((row) => normalizeGuide(row, company));
  if (new Set(guides.map((g) => g.id)).size !== guides.length) throw new Error("Listado duplicado");
  return guides;
}

export const monthlyCarrierGuides = unstable_cache(async (from: string, to: string) =>
  (await reportGuides({ envio_desde: from, envio_hasta: to }, to)).filter((g) => g.shipped >= from && g.shipped <= to)
    .map(({ city, carrier, shipped, final, state, active }) => ({ city, carrier, shipped, final, state, active })),
["guias-comparativo-destino-v1"], { revalidate: 300 });

export const assistantGuideRows = unstable_cache(async (type: "entregas" | "devueltas" | "creadas", from: string, to: string) => {
  const final = type !== "creadas";
  // Creation timestamps in Effi are UTC. Apply the Bogotá day boundary before counting.
  const params: Record<string,string> = final
    ? { est_guia_efficommerce: type === "entregas" ? "4" : "5", estado_final_desde: from, estado_final_hasta: to }
    : { desde: from, hasta: addDays(to, 1) + " 23:59:59" };
  const guides = await reportGuides(params, addDays(to, 1));
  return guides.filter((g) => {
    const date = final ? g.final : g.created.slice(0,10);
    return date >= from && date <= to && (!final || g.state === params.est_guia_efficommerce);
  }).map((g) => ({ ciudad: g.city, transportadora: g.carrier, estado: guideStatus[g.state] || g.status }));
}, ["logybot-guias-periodo-v1"], { revalidate: 300 });

export const assistantOrderRows = unstable_cache(async (from: string, to: string) => {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) throw new Error("Falta configurar Effi");
  const rows = await listEffi("guia_transporte", { empresa: company, vigente: "1", desde: from, hasta: addDays(to, 1) + " 23:59:59" }, true);
  const keys = rows.map((row) => rowKey(row.empresa, row.sucursal, row.id));
  if (new Set(keys).size !== keys.length) throw new Error("Listado duplicado");
  return uniqueOrderRows(rows.filter((row) => ownGuide(row, company) && string(row.t_trans_ref) === "4").flatMap((row) => {
    const reference = guidePackageFromEffi(row).remission;
    if (!reference) return [];
    const guide = normalizeGuide(row, company);
    const created = guide.created.slice(0, 10);
    return created >= from && created <= to ? [{ key: rowKey(company, reference.branch, reference.id),
      created: guide.created, ciudad: guide.city, transportadora: guide.carrier }] : [];
  }));
}, ["logybot-pedidos-remisiones-v1"], { revalidate: 300, tags: [effiTrackingCacheTag] });

export const assistantNovelties = unstable_cache(async (from: string, to: string, state = "1") => {
  const empresa = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(empresa)) throw new Error("Effi sin configurar");
  const rows = await listEffi("novedad_guia_transporte", { empresa, desde: from, hasta: addDays(to, 1) + " 04:59:59",
    vigente: "1", t_novedad: "2", est_novedad: state }, true);
  return rows.filter((r) => {
    if (string(r.empresa) !== empresa || string(r.est_novedad) !== state) return false;
    const raw = string(r.fecha_trans).replace(" ", "T").replace(/^(.*T[\d:.]+)$/, "$1Z");
    const date = bogotaDate(new Date(raw));
    return date >= from && date <= to;
  }).map((r) => ({ ciudad: string(r.nombre_ciudad_destinatario), transportadora: string(r.nombre_transportadora_efficommerce) || string(r.nombre_transportadora), motivo: string(r.nombre_novedad) }));
}, ["logybot-novedades-periodo-v2"], { revalidate: 180, tags: [effiNoveltyCacheTag] });

export const assistantRelations = unstable_cache(async (from: string, to: string) => {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) throw new Error("Effi sin configurar");
  const rows = await listEffi("relacion_despacho", { empresa: company, desde: "2020-01-01", hasta: addDays(to,1) + " 23:59:59",
    despacho_desde: from, despacho_hasta: to, vigente: "1" }, true);
  return rows.flatMap((r) => {
    const day = string(r.fecha_despacho).slice(0,10);
    if (day < from || day > to) return [];
    if (!Array.isArray(r.lista_detalles)) throw new Error("Relación incompleta");
    const docs = r.lista_detalles.filter((item: Row) => string(item.empresa_ref) === company);
    return docs.length ? [{ ruta: string(r.nombre_ruta_logistica), documentos: docs.length }] : [];
  });
}, ["logybot-relaciones-periodo-v1"], { revalidate: 180 });

export const openCarrierGuides = unstable_cache(async (today: string) => {
  const groups = await Promise.all(monitoredStates.map(async (state) =>
    (await reportGuides({ est_guia_efficommerce: state }, today)).filter((g) => g.state === state)));
  return [...new Map(groups.flat().map((g) => [g.id, g])).values()];
}, ["guias-abiertas-transportadora-v2"], { revalidate: 300 });

export const lastCarrierMovement = unstable_cache(async (key: string, from: string, today: string) => {
  const [company, sucursal, id] = key.split(":");
  if (company !== process.env.EFFI_COMPANY_ID) throw new Error("Empresa inesperada");
  const rows = await listEffi("hist_est_guia_transporte", { empresa: company, sucursal, id,
    cambio_estado_desde: from + " 00:00:00", cambio_estado_hasta: addDays(today, 1) + " 04:59:59" }, true);
  let latest = "";
  for (const row of rows) {
    if ((row.empresa && string(row.empresa) !== company) || string(row.sucursal) !== sucursal || string(row.id) !== id) throw new Error("Historial no confirmado");
    if (string(row.guia_inicial_adicional) === "0") continue;
    const raw = string(row.fecha_hist_est);
    const stamp = new Date(raw.replace(" ", "T").replace(/^(.*T[\d:.]+)$/, "$1Z"));
    if (!Number.isFinite(stamp.valueOf())) throw new Error("Movimiento sin fecha");
    const date = bogotaDate(stamp);
    if (date > latest && date <= today) latest = date;
  }
  return latest;
}, ["ultimo-movimiento-guia-v1"], { revalidate: 300 });

export const effiLocalDispatchTotals = unstable_cache(localDispatchTotals, ["effi-despachos-locales-mensuales-v1"], { revalidate: 300 });

async function dispatchesForPeriod(from: string, to: string, requireRelation = false) {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) throw new Error("Effi sin configurar");
  const created = { desde: "2020-01-01", hasta: to + " 23:59:59", vigente: "1" };
  const [allRelations, sent] = await Promise.all([
    listEffi("relacion_despacho", { ...created, despacho_desde: from, despacho_hasta: to }, true),
    listEffi("guia_transporte", { ...created, empresa: company, envio_desde: from, envio_hasta: to }, true),
  ]);
  const relations = allRelations.filter((row) => string(row.fecha_despacho) >= from && string(row.fecha_despacho) <= to);
  const byRelation = new Map(relations.map((row) => [rowKey(row.sucursal, row.id), row]));
  const relationOf = (row: Row) => rowKey(row.sucursal_relacion_despacho, row.id_relacion_despacho);
  const referenceOf = (row: Row) => rowKey(row.t_trans_ref, row.sucursal_ref, row.id_ref);
  const documentTypes = new Set(["1", "4"]);
  const details = [...byRelation].flatMap(([key, relation]) => {
    if (!Array.isArray(relation.lista_detalles)) throw new Error("Relación Effi sin detalle");
    return (relation.lista_detalles as Row[]).filter((detail) =>
      string(detail.empresa_ref) === company && /^\d+$/.test(string(detail.id_ref)))
      .map((detail) => ({ key, relation, detail }));
  });
  const documentRelations = new Map<string, string | null>();
  for (const { key, detail } of details) {
    if (!documentTypes.has(string(detail.t_trans_ref)) || !/^\d+$/.test(string(detail.sucursal_ref))) continue;
    const reference = referenceOf(detail);
    const previous = documentRelations.get(reference);
    documentRelations.set(reference, previous === undefined || previous === key ? key : null);
  }
  const found = new Map<string, Guide>();
  const matched = new Set<string>();

  function add(row: Row, relation?: Row) {
    const local = isLocalDispatch(string(row.nombre_ciudad_destinatario));
    const sentDate = string(row.fecha_envio).slice(0, 10);
    if (requireRelation ? !relation : local ? sentDate < from || sentDate > to : !relation) return;
    const guide = normalizeGuide(row, company);
    if ((requireRelation || !local) && relation) {
      guide.dispatchDate = string(relation.fecha_despacho);
      guide.relation = string(relation.id_transaccion) || guide.relation || string(relation.id);
    }
    found.set(guide.id, guide);
  }

  for (const row of sent.filter((row) => ownGuide(row, company))) {
    const linked = relationOf(row);
    const key = linked === ":" ? documentRelations.get(referenceOf(row)) ?? "" : linked;
    const relation = byRelation.get(key);
    if (relation) matched.add(key + ":" + referenceOf(row));
    add(row, relation);
  }

  const missing = details.filter(({ key, detail }) => !matched.has(key + ":" + referenceOf(detail)));
  for (let start = 0; start < missing.length; start += 4) {
    await Promise.all(missing.slice(start, start + 4).map(async ({ key, relation, detail }) => {
      const document = documentTypes.has(string(detail.t_trans_ref));
      const filters: Record<string, string> = document
        ? { id_ref: string(detail.id_ref) } : { id: string(detail.id_ref), sucursal: string(detail.sucursal_ref) };
      const options = await listEffi("guia_transporte", { ...created, empresa: company, ...filters });
      for (const row of options) {
        if (!ownGuide(row, company)) continue;
        if (relationOf(row) === key || (document && relationOf(row) === ":" && referenceOf(row) === referenceOf(detail) &&
          documentRelations.get(referenceOf(detail)) === key)) {
          add(row, relation);
        }
      }
    }));
  }
  return { guides: [...found.values()], at: new Date().toISOString() };
}
export const relatedDispatchGuides = unstable_cache(async (from: string, to: string) =>
  (await dispatchesForPeriod(from, to, true)).guides.filter((g) => g.active && !["4","5","6","7"].includes(g.state)),
["recogidas-relacion-v1"], { revalidate: 300 });

export const waitingOfficeGuides = unstable_cache(async (today: string) =>
  (await reportGuides({ est_guia_efficommerce: "9" }, today)).filter((g) => g.state === "9"),
["alertas-permanencia-oficina-v1"], { revalidate: 300 });

export const generatedDeliveryGuides = unstable_cache(async (today: string) =>
  (await reportGuides({ est_guia_efficommerce: "1" }, today)).filter((g) => g.state === "1" && g.expectedDelivery && g.expectedDelivery < today),
["generadas-entrega-vencida-v1"], { revalidate: 300 });

export const originalGuideEvents = unstable_cache(async (key: string, from: string, today: string) => {
  const [empresa, sucursal, id] = key.split(":");
  if (empresa !== process.env.EFFI_COMPANY_ID || !/^\d+$/.test(id)) throw new Error("Guía inválida");
  const rows = await listEffi("hist_est_guia_transporte", { empresa, sucursal, id, cambio_estado_desde: from,
    cambio_estado_hasta: addDays(today,1) + " 04:59:59" }, true);
  return rows.flatMap((r) => {
    if (string(r.id) !== id || string(r.sucursal) !== sucursal || (r.empresa && string(r.empresa) !== empresa)) throw new Error("Historial no confirmado");
    if (string(r.guia_inicial_adicional) === "0") return [];
    const raw = string(r.fecha_hist_est).replace(" ", "T").replace(/^(.*T[\d:.]+)$/, "$1Z");
    const at = new Date(raw).toISOString();
    return [{ at, state: string(r.est_guia_new_efficommerce), carrierStatus: string(r.estado_new) }];
  });
}, ["eventos-alertas-guia-v1"], { revalidate: 300 });

export const effiDailyDispatches = unstable_cache((date: string) => dispatchesForPeriod(date, date),
  ["effi-despachos-diarios-v4"], { revalidate: 120, tags: [effiDispatchCacheTag] });

export const assistantDispatchRows = unstable_cache(async (from: string, to: string) =>
  (await dispatchesForPeriod(from, to)).guides.map((g) => ({ ciudad: g.city, transportadora: g.carrier })),
["logybot-despachos-periodo-v1"], { revalidate: 300 });

export const guideIncidentReasons = unstable_cache(async (number: string, created: string, today: string) => {
  const empresa = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(empresa) || !/^\d{6,20}$/.test(number)) throw new Error("Guía inválida");
  const rows = await listEffi("novedad_guia_transporte", { empresa, guia_novedad: number, desde: created.slice(0,10),
    hasta: addDays(today,1) + " 04:59:59", vigente: "1" }, true);
  return rows.filter((r) => string(r.empresa) === empresa && string(r.guia_novedad) === number)
    .map((r) => ({ day: string(r.fecha_trans_transportadora || r.fecha_trans).slice(0,10),
      reason: string(r.nombre_novedad) || "Motivo sin clasificar", state: string(r.estado_novedad) }))
    .sort((a,b) => b.day.localeCompare(a.day)).slice(0,10);
}, ["logybot-motivos-guia-v1"], { revalidate: 180 });

export async function effiGuideDetail(number: string) {
  const company = process.env.EFFI_COMPANY_ID;
  if (!company || !/^\d+$/.test(company) || !/^\d{6,20}$/.test(number)) throw new Error("Consulta de guía inválida");
  const { rows, total } = await getEffi("guia_transporte", { empresa: company, guia: number }, 1);
  const guide = selectEffiGuide(rows, total, company, number);
  return guide ? formatEffiGuideDetail(number, guide) : null;
}

async function findEffiGuideRow(key: string, number: string, signal: AbortSignal) {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  const [owner, sucursal, id] = key.split(":");
  if (!company || !(owner === company && /^\d+$/.test(sucursal) && /^\d+$/.test(id) || !key && /^\d{1,20}$/.test(number))) return null;
  const filter: Record<string, string> = key ? { sucursal, id } : { guia: number };
  const { rows, total } = await getEffi("guia_transporte", filter, 1, 15, signal);
  const matching = rows.filter((row) => string(row.empresa) === company &&
    (key ? rowKey(row.empresa, row.sucursal, row.id) === key : string(row.guia) === number));
  return matching.length === 1 && total <= rows.length ? { row: matching[0], company } : null;
}

export async function findEffiTrackingGuide(key: string, number: string, signal = AbortSignal.timeout(6500)) {
  const match = await findEffiGuideRow(key, number, signal);
  return match ? normalizeGuide(match.row, match.company) : null;
}

export async function findEffiTrackingSelection(key: string, number: string) {
  const match = await findEffiGuideRow(key, number, AbortSignal.timeout(6500));
  return match ? { guide: normalizeGuide(match.row, match.company), packageInfo: guidePackageFromEffi(match.row) } : null;
}

export async function effiGuidePackage(key: string) {
  const match = await findEffiGuideRow(key, "", AbortSignal.timeout(6500));
  return match ? guidePackageFromEffi(match.row) : null;
}

export async function effiRemissionPackage(reference: NonNullable<GuidePackageInfo["remission"]>) {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) return null;
  const { rows, total } = await getEffi("remision_v", { sucursal: reference.branch, id: reference.id }, 1, 15, AbortSignal.timeout(6500));
  return selectEffiRemissionPackage(rows, total, company, reference);
}

export const effiTrackingDeparture = unstable_cache(async (relation: string) => {
  if (!/^\d+:\d+$/.test(relation)) return "";
  const [sucursal, id] = relation.split(":");
  const { rows } = await getEffi("relacion_despacho", { sucursal, id, vigente: "1" }, 1, 15, AbortSignal.timeout(3000));
  const matches = rows.filter((row) => rowKey(row.sucursal, row.id) === relation && string(row.vigente) === "1" &&
    (!row.empresa || string(row.empresa) === process.env.EFFI_COMPANY_ID));
  const date = matches.length === 1 ? string(matches[0].fecha_despacho).slice(0, 10) : "";
  return /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) ? date : "";
}, ["effi-seguimiento-despacho-v1"], { revalidate: 300, tags: [effiTrackingCacheTag] });

export async function effiOfficeGuide(reference: string) {
  const match = await findEffiGuideRow(reference.includes(":") ? reference : "", reference, AbortSignal.timeout(6500));
  return match ? { guide: normalizeGuide(match.row, match.company), recipient: effiRecipient(match.row) } : null;
}

export const effiTrackingOrigin = unstable_cache(async (id: string) =>
  (await findEffiTrackingGuide(id, "", AbortSignal.timeout(2500)))?.origin ?? "",
["effi-seguimiento-origen-v1"], { revalidate: 300, tags: [effiTrackingCacheTag] });

export async function readEffiNovelties(today: string, page: number, state: string, showDetails = false) {
  const from = addDays(today, -6);
  const result = await getEffi("novedad_guia_transporte", { desde: from, hasta: today + " 23:59:59", vigente: "1", t_novedad: "2", est_novedad: state }, page);
  return { ...result, from, rows: result.rows.filter((r) => string(r.empresa) === process.env.EFFI_COMPANY_ID).map(normalizeEffiNovelty)
    .map((item) => ({ key: item.key, number: item.number, reason: item.reason, at: item.at, carrier: item.carrier,
      city: item.recipient.city, stateLabel: item.stateLabel, lastManagement: item.lastManagement, managementCount: item.managementCount,
      details: showDetails ? item : null })) };
}

export const effiNovelties = unstable_cache((today: string, page: number, state: string) => readEffiNovelties(today, page, state),
  ["effi-novedades-estado-v3"], { revalidate: 90, tags: [effiNoveltyCacheTag] });

export async function effiNoveltyByKey(key: string, number: string) {
  const [branch, id, extra] = key.split(":");
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!noveltyId(company) || !noveltyId(branch) || !noveltyId(id ?? "") || extra !== undefined || !number || number.length > 20) return null;
  const { rows } = await getEffi("novedad_guia_transporte", { id, sucursal: branch, vigente: "1", t_novedad: "2" }, 1);
  const matches = rows.map(normalizeEffiNovelty).filter((item) => item.company === company && item.key === key && item.number === number);
  return matches.length === 1 ? matches[0] : null;
}

export async function effiNoveltyHistory(item: EffiNovelty) {
  const rows = await listEffi("gestion_novedad_guia_transporte", { id: item.id }, true);
  return rows.filter((row) => string(row.empresa) === item.company && string(row.id) === item.id &&
    string(row.guia_novedad) === item.number).map(normalizeEffiSolution).sort((a, b) => b.at.localeCompare(a.at));
}

export async function effiNoveltyOptions(item: EffiNovelty, today: string) {
  if (!canSolveEffiNovelty(item)) return [];
  const catalog = effiSolutionCatalog(item);
  if (catalog) return catalog;
  const rows = await listEffi("gestion_novedad_guia_transporte", {
    desde: "2020-01-01", hasta: addDays(today, 1) + " 04:59:59",
    transportadora_efficommerce: item.carrierId, id_novedad: item.reasonId,
  }, true);
  return confirmedEffiSolutions(rows, item);
}

export async function postEffiNoveltySolution(item: EffiNovelty, payload: NonNullable<ReturnType<typeof effiSolutionPayload>>) {
  const response = await fetch(effi + "/api/gestion_novedad_guia_transporte", {
    method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify(payload),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  return readEffiSolutionReceipt(response, item, payload.id_solucion);
}

export const effiOfficePickups = unstable_cache(async (today: string, page: number) => {
  const company = process.env.EFFI_COMPANY_ID ?? "";
  if (!/^\d+$/.test(company)) throw new Error("Effi sin configurar");
  const result = await getEffi("guia_transporte", {
    empresa: company, desde: "2020-01-01", hasta: today + " 23:59:59", vigente: "1", est_guia_efficommerce: "9",
  }, page, 20, AbortSignal.timeout(6500));
  return { page, total: result.total, pages: result.pages, rows: result.rows.filter((row) => ownGuide(row, company) &&
    string(row.est_guia_efficommerce) === "9").map((row) => normalizeGuide(row, company)) };
}, ["effi-retiros-oficina-v1"], { revalidate: 60, tags: [effiTrackingCacheTag] });

export const effiDispatches = unstable_cache(async (today: string, page: number) => {
  const from = addDays(today, -6);
  const result = await getEffi("relacion_despacho", { desde: from, hasta: today + " 23:59:59", vigente: "1" }, page);
  return { ...result, from, rows: result.rows.map((r) => ({
    key: string(r.sucursal) + ":" + string(r.id), number: string(r.id_transaccion) || string(r.id),
    route: string(r.nombre_ruta_logistica), at: string(r.fecha_despacho), documents: string(r.cant_documentos), packages: string(r.cant_paquetes),
  })) };
}, ["effi-relaciones-despacho-v2"], { revalidate: 45, tags: [effiDispatchCacheTag] });

const cachedGuideHistory = unstable_cache(async (key: string, today: string, final: string, page: number) => {
  const [company, sucursal, id] = key.split(":");
  if (company !== process.env.EFFI_COMPANY_ID || !/^\d+$/.test(sucursal) || !/^\d+$/.test(id)) throw new Error("Guía sin vínculo Effi");
  const signal = AbortSignal.timeout(6500);
  const read = (to: string) => getEffi("hist_est_guia_transporte", {
    id, sucursal, cambio_estado_desde: addDays(to, -30), cambio_estado_hasta: to + " 23:59:59",
  }, page, 15, signal);
  const recent = await read(today);
  const useFinal = !recent.total && Boolean(final) && final < addDays(today, -30);
  const result = useFinal ? await read(final) : recent;
  return { ...result, from: addDays(useFinal ? final : today, -30), rows: result.rows.filter((r) => (!r.empresa || string(r.empresa) === company) &&
    string(r.sucursal) === sucursal && string(r.id) === id)
    .map((r) => ({ at: string(r.fecha_hist_est).replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d(?:\.\d+)?)$/, "$1T$2Z"),
      state: string(r.estado_new), globalState: string(r.estado_new_efficommerce), returned: string(r.guia_inicial_adicional) === "0" })) };
}, ["effi-seguimiento-historial-v1"], { revalidate: 60, tags: [effiTrackingCacheTag] });

export function effiGuideHistory(guide: Guide, today: string, page: number) {
  return cachedGuideHistory(guide.id, today, guide.final, page);
}
