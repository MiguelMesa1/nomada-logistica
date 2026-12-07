import { effiNovelties, readEffiNovelties } from "./effi-insights";
import { normalizeEffiNovelty } from "./effi-novelty";
import { logisticsGuidePage, logisticsRecipientRefs } from "./logistics-store";
import { guidePhoneSearch, matchesCaseSearch, type WorkRecord } from "./logistics";
import { demo } from "./store";
import { noveltySourceLabel } from "./novelty-case";
export { isNoveltyCase, manualNoveltyMarker, noveltyMarkers, noveltySourceLabel } from "./novelty-case";

export async function reportedNovelties(today: string, page: number, state = "1", showDetails = false) {
  if (!demo) {
    const result = await (showDetails ? readEffiNovelties(today, page, state, true) : effiNovelties(today, page, state));
    return { ...result, rows: result.rows.map((row) => ({ ...row, sourcePage: page })) };
  }
  const { rows } = await logisticsGuidePage("novedades", today, new URLSearchParams());
  const visible = state === "1" ? rows : [];
  return { from: today, pages: 1, total: visible.length, rows: visible.map((guide) => ({
    key: guide.id, number: guide.number, reason: "Confirmación de dirección", at: guide.created, sourcePage: 1,
    carrier: guide.carrier, city: guide.city, stateLabel: "Pendiente de solución", lastManagement: "", managementCount: "0",
    details: showDetails ? normalizeEffiNovelty({
      id: guide.id.split(":").at(-1), guia_novedad: guide.number, guia: guide.number, id_transaccion_guia: guide.reference,
      tipo_novedad: "Requiere solución de la empresa", fecha_trans_transportadora: guide.created, vigente_guia: "1",
      nombre_ciudad_remitente: guide.origin, nombre_ciudad_destinatario: guide.city,
      nombre_destinatario: guide.recipient?.name, telefonos_destinatario: guide.recipient?.phone,
      aclaracion: "Confirmar los datos de entrega con el destinatario.", cant_gestion: "0", guia_inicial_adicional: "1",
    }) : null,
  })) };
}

export async function searchReportedNovelties(today: string, page: number, search: string, state = "1", showDetails = false) {
  const [first, contacts] = await Promise.all([reportedNovelties(today, 1, state, showDetails), logisticsRecipientRefs(search)]);
  const limit = Math.min(first.pages, 12);
  const reports = [...first.rows];
  for (let start = 2; start <= limit; start += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, limit - start + 1) },
      (_, i) => reportedNovelties(today, start + i, state, showDetails)));
    reports.push(...batch.flatMap(({ rows }) => rows));
  }
  const phone = guidePhoneSearch(search);
  const hits = reports.filter((row) => matchesCaseSearch(search, row.number, row.details?.recipient.name ?? "") ||
    contacts.has(row.number) || Boolean(phone && row.details?.recipient.phones.replace(/\D/g, "").includes(phone)));
  return { ...first, total: hits.length, pages: Math.max(1, Math.ceil(hits.length / 15)),
    rows: hits.slice((page - 1) * 15, page * 15), limited: first.pages > limit };
}

export function linkedNoveltyCases(records: WorkRecord[]) {
  const byReport = new Map<string, WorkRecord>();
  for (const item of records) {
    if (item.type !== "pqrs") continue;
    const source = item.detail.split(/\r?\n/).find((line) => line.startsWith(noveltySourceLabel))?.slice(noveltySourceLabel.length);
    const key = item.guide + ":" + source;
    if (source && !byReport.has(key)) byReport.set(key, item);
  }
  return byReport;
}
