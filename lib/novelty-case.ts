import type { WorkRecord } from "./logistics.ts";

export const noveltySourceLabel = "Novedad Effi: ";
export const manualNoveltyMarker = "Registro manual desde Novedades";
export const noveltyMarkers = [noveltySourceLabel, manualNoveltyMarker];
export const isNoveltyCase = (record: Pick<WorkRecord, "type" | "detail">) => record.type === "pqrs" &&
  noveltyMarkers.some((marker) => record.detail.includes(marker));
