import { effiNovelties } from "./effi-insights";
import { logisticsGuidePage, logisticsRecipientRefs } from "./logistics-store";
import { matchesCaseSearch, type WorkRecord } from "./logistics";
import { demo } from "./store";
import { noveltySourceLabel } from "./novelty-case";
export { isNoveltyCase, manualNoveltyMarker, noveltyMarkers, noveltySourceLabel } from "./novelty-case";

export async function reportedNovelties(today: string, page: number, state = "1") {
  if (!demo) {
    const result = await effiNovelties(today, page, state);
    return { ...result, rows: result.rows.map((row) => ({ ...row, sourcePage: page })) };
  }
  const { rows } = await logisticsGuidePage("novedades", today, new URLSearchParams());
  const visible = state === "1" ? rows : [];
  return { from: today, pages: 1, total: visible.length, rows: visible.map((guide) => ({
    key: guide.id, number: guide.number, reason: "Confirmación de dirección", at: guide.created, sourcePage: 1,
    carrier: guide.carrier, city: guide.city, stateLabel: "Pendiente de solución", lastManagement: "", managementCount: "0",
  })) };
}

export async function searchReportedNovelties(today: string, page: number, search: string, state = "1") {
  const [first, contacts] = await Promise.all([reportedNovelties(today, 1, state), logisticsRecipientRefs(search)]);
  const limit = Math.min(first.pages, 12);
  const reports = [...first.rows];
  for (let start = 2; start <= limit; start += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, limit - start + 1) },
      (_, i) => reportedNovelties(today, start + i, state)));
    reports.push(...batch.flatMap(({ rows }) => rows));
  }
  const hits = reports.filter((row) => matchesCaseSearch(search, row.number) || contacts.has(row.number));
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
