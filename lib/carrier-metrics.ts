import { bogotaDate, validDate } from "./format.ts";
import type { Guide } from "./logistics.ts";

export const monitoredStates = ["2", "3", "8", "9"];
export const defaultIdleDays = 3;
export const maxIdleDays = 30;
export const carrierName = (guide: Pick<Guide, "carrier">) => guide.carrier.trim() || "Sin transportadora";
const elapsedDays = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86400000;

export function destinationDeliveryWindow(today: string, syncedAt?: string) {
  const end = new Date(today + "T00:00:00Z");
  const start = new Date(end);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 3);
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  const cutoff = syncedAt ? new Date(syncedAt) : undefined;
  const cutoffDate = cutoff && Number.isFinite(cutoff.getTime()) ? bogotaDate(cutoff) : today;
  return { from: start.toISOString().slice(0, 10), to: cutoffDate < today ? cutoffDate : today };
}

export function idleAlert(guide: Guide, lastEvent: string, historyFrom: string, today: string, threshold: number) {
  if (!guide.active || guide.state === "9" || !monitoredStates.includes(guide.state)) return null;
  const known = [lastEvent, guide.shipped, guide.created.slice(0, 10)].filter(validDate).sort().at(-1);
  if (!known) return null;
  const atLeast = known < historyFrom;
  const last = atLeast ? historyFrom : known;
  const days = elapsedDays(last, today);
  return days >= threshold ? { guide, days, last, atLeast, threshold } : null;
}

export function carrierComparison(guides: Pick<Guide, "active" | "city" | "shipped" | "carrier" | "state" | "final">[], city: string, from: string, to: string, today: string) {
  const groups = new Map<string, { sent: number; delivered: number; timed: number; days: number }>();
  for (const guide of guides) {
    if (!guide.active || guide.city !== city || !validDate(guide.shipped) || guide.shipped < from || guide.shipped > to) continue;
    const carrier = carrierName(guide);
    const group = groups.get(carrier) ?? { sent: 0, delivered: 0, timed: 0, days: 0 };
    group.sent++;
    if (guide.state === "4") {
      group.delivered++;
      if (validDate(guide.final) && guide.final >= guide.shipped && guide.final <= today) {
        group.timed++;
        group.days += elapsedDays(guide.shipped, guide.final);
      }
    }
    groups.set(carrier, group);
  }
  return Array.from(groups, ([carrier, group]) => ({ carrier, ...group,
    rate: 100 * group.delivered / group.sent, average: group.timed ? group.days / group.timed : null,
  })).sort((a, b) => b.sent - a.sent || a.carrier.localeCompare(b.carrier, "es"));
}
