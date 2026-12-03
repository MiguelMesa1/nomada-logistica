import { effiNovelties } from "./effi-insights";
import { logisticsGuidePage, logisticsRecipientRefs } from "./logistics-store";
import { matchesCaseSearch, type WorkRecord } from "./logistics";
import { demo } from "./store";

export async function reportedNovelties(today: string, page: number) {
  if (!demo) {
    const result = await effiNovelties(today, page);
    return { ...result, rows: result.rows.map((row) => ({ ...row, sourcePage: page })) };
  }
  const { rows } = await logisticsGuidePage("novedades", today, new URLSearchParams());
  return { from: today, pages: 1, total: rows.length, rows: rows.map((guide) => ({
    key: guide.id, number: guide.number, reason: "Confirmación de dirección", at: guide.created, sourcePage: 1,
  })) };
}

export async function searchReportedNovelties(today: string, page: number, search: string) {
  const [first, contacts] = await Promise.all([reportedNovelties(today, 1), logisticsRecipientRefs(search)]);
  const limit = Math.min(first.pages, 12);
  const reports = [...first.rows];
  for (let start = 2; start <= limit; start += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, limit - start + 1) },
      (_, i) => reportedNovelties(today, start + i)));
    reports.push(...batch.flatMap(({ rows }) => rows));
  }
  const hits = reports.filter((row) => matchesCaseSearch(search, row.number) || contacts.has(row.number));
  return { ...first, total: hits.length, pages: Math.max(1, Math.ceil(hits.length / 15)),
    rows: hits.slice((page - 1) * 15, page * 15), limited: first.pages > limit };
}

export const noveltySourceLabel = "Novedad Effi: ";
export const manualNoveltyMarker = "Registro manual desde Novedades";
export const noveltyMarkers = [noveltySourceLabel, manualNoveltyMarker];
export const isNoveltyCase = (record: Pick<WorkRecord, "type" | "detail">) => record.type === "pqrs" && noveltyMarkers.some((marker) => record.detail.includes(marker));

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
