import { addDays, validDate } from "./format.ts";

export type TrackingEvent = { at: string; state: string; carrierStatus: string };
export const calendarDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

export const officeFilterFields = ["guiaOficina", "destinoOficina", "transportadoraOficina", "diasMinOficina", "diasMaxOficina"] as const;

export function matchesOfficeDays(entry: string | null, today: string, min: number | null, max: number | null) {
  if (!entry || !validDate(entry)) return false;
  const days = calendarDays(entry, today);
  return days >= (min ?? 0) && (max === null || days <= max);
}

export function officeArrival(events: TrackingEvent[]) {
  let entered = "";
  for (const event of [...events].sort((a,b) => a.at.localeCompare(b.at))) {
    if (event.state === "9") entered ||= event.at;
    else if (event.state) entered = "";
  }
  return entered ? new Date(Date.parse(entered) - 5 * 3600000).toISOString().slice(0,10) : null;
}

export function carrierReceived(events: TrackingEvent[]) {
  return events.some((event) => ["2","3","4","5","6","8","9"].includes(event.state) ||
    /\b(admitid[oa]|recogid[oa]|recolectad[oa]|reparto|en transporte|en transito|centro (de )?acopio|recibid[oa] (?:en|por) transportadora)\b/i
      .test(event.carrierStatus.normalize("NFD").replace(/\p{M}/gu,"")));
}

const holidayCache = new Map<number,Set<string>>();
function holidays(year: number) {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  // Gregorian Easter (Meeus/Jones/Butcher); Colombian movable holidays follow Easter.
  const floor = Math.floor, a = year % 19, b = floor(year / 100), c = year % 100;
  const h = (19*a + b - floor(b/4) - floor((b-floor((b+8)/25)+1)/3) + 15) % 30;
  const l = (32 + 2*(b%4) + 2*floor(c/4) - h - c%4) % 7;
  const n = h+l-7*floor((a+11*h+22*l)/451)+114;
  const easter = new Date(Date.UTC(year, floor(n/31)-1, n%31+1)).toISOString().slice(0,10);
  const fixed = new Set(["01-01","05-01","07-20","08-07","12-08","12-25"].map((d) => year+"-"+d));
  const mondayHolidays = ["01-06","03-19","06-29","08-15","10-12","11-01","11-11"];
  if (year >= 2026) mondayHolidays.push("07-09"); // Ley 2578 de 2026
  for (const d of mondayHolidays) {
    const day = year+"-"+d;
    fixed.add(addDays(day,(8-new Date(day).getUTCDay())%7));
  }
  for (const offset of [-3,-2,43,64,71]) fixed.add(addDays(easter,offset));
  holidayCache.set(year,fixed);
  return fixed;
}

export function pickupBusinessDays(dispatch: string, today: string, clock: string, cutoff: string) {
  if (!validDate(dispatch) || dispatch >= today) return 0;
  let total = 0;
  const end = clock < cutoff ? addDays(today,-1) : today;
  for (let d = addDays(dispatch,1); d <= end; d = addDays(d,1)) {
    const weekday = new Date(d).getUTCDay();
    if (weekday > 0 && weekday < 6 && !holidays(Number(d.slice(0,4))).has(d)) total++;
  }
  return total;
}
