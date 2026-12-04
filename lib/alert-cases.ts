import { bogotaDate } from "./format.ts";

export const alertCaseTitles = {
  actividad: "Guía sin movimiento",
  vencidas: "Entrega vencida",
  recogidas: "Recogida por verificar",
} as const;

type AlertCase = { id: string; guide: string; title: string; state: string; at: string; updated: string };

export function indexAlertCases(cases: readonly AlertCase[], title: string) {
  const byGuide = new Map<string, AlertCase>();
  for (const record of cases) {
    if (record.title !== title) continue;
    const previous = byGuide.get(record.guide);
    if (!previous || record.at > previous.at) byGuide.set(record.guide, record);
  }
  return byGuide;
}

export function linkedAlertCase(cases: ReadonlyMap<string, AlertCase>, guide: { id: string; number: string }, since: string) {
  const byId = cases.get(guide.id);
  const byNumber = cases.get(guide.number);
  const record = byId && byNumber ? (byId.at >= byNumber.at ? byId : byNumber) : byId ?? byNumber;
  if (!record) return;
  const resolved = record.state === "Resuelto" || record.state === "Cerrado";
  if (!resolved || bogotaDate(new Date(record.updated)) >= since) return { id: record.id, resolved };
}

