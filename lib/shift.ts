import { validDate } from "./format.ts";

export type ShiftType = "pqrs" | "oficina" | "tareas" | "cambios";
export type ShiftNoticeType = "novedades" | "oficina";
export function shiftNoticeUrl(type: ShiftNoticeType, seen: boolean, page: number) {
  const params = new URLSearchParams({ modulo: "turno", areaTurno: "PQRS", vistaTurno: type });
  if (seen) params.set("avisos", "vistos");
  if (page > 1) params.set(type === "oficina" ? "paginaOficina" : "paginaEffi", String(page));
  return "/?" + params;
}
export type ShiftItem = {
  id: string; type: ShiftType; title: string; state: string; guide: string; detail: string;
  due: string; priority: string; assigned: string; review: string; updated: string; number: string;
  lastNote: string; lastAuthor: string; contact: string; assigneeName?: string;
};

export function contactInstant(local: string, now: number) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(local) || !validDate(local.slice(0, 10))) return null;
  const instant = new Date(local + ":00-05:00");
  return instant.getTime() > now ? instant.toISOString() : null;
}

export function shiftPriority(item: Pick<ShiftItem, "contact" | "due" | "priority">, now: string, today: string) {
  if (item.contact) return item.contact <= now ? 0 : 3;
  if (item.due && item.due < today) return 0;
  return item.priority === "Alta" || item.due === today ? 1 : 2;
}

export const contactLabel = (iso: string) => new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short",
}).format(new Date(iso));
