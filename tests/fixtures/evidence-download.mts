import { mock } from "node:test";
import type { LogisticsProfile } from "../../lib/logistics.ts";

type EvidenceRecord = {
  type: string;
  assigned: string;
  review: string;
  content_type: string;
  object_key: string;
};

export const pdfContent = "%PDF-1.7\nEvidencia sintética";
export const logisticsProfile = mock.fn<() => Promise<LogisticsProfile | null>>();
export const getEvidence = mock.fn<(id: string) => Promise<EvidenceRecord | null>>();
export const downloadEvidence = mock.fn(async (_key: string) => ({ data: new Blob([pdfContent]) }));
