import type { Pool } from "pg";
import { fetchReturnIndicator } from "./effi-return-indicator.ts";
import { addDays, validDate } from "./format.ts";

type ReturnSnapshot = { at: Date; payload: Awaited<ReturnType<typeof fetchReturnIndicator>> };
const snapshotId = (month: string) => "effi-returns:" + month;

export function effiRange(today: string, from: string, to: string) {
  return validDate(from) && validDate(to) && from <= to && to <= today ? { from, to } : null;
}

export function effiPeriod(today: string, selected = "", fallback = addDays(today.slice(0, 7) + "-01", -1).slice(0, 7)) {
  const current = today.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(selected) && selected >= "2020-01" && selected <= current
    ? selected : fallback;
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  return { month, from: month + "-01", to: month === current ? today : monthEnd };
}

export async function readReturnSnapshot(db: Pick<Pool, "query">, month: string) {
  const { rows } = await db.query<ReturnSnapshot>(
    "select at, payload from logistica.sources where id=$1 and status='ok'",
    [snapshotId(month)],
  );
  return rows[0] ?? null;
}

export async function refreshReturnSnapshot(db: Pick<Pool, "query">, { from, to }: ReturnType<typeof effiPeriod>, apiKey?: string) {
  const started = new Date();
  const payload = await fetchReturnIndicator(from, to, apiKey);
  await db.query("select logistica.save_effi_return_snapshot($1, $2)", [started, payload]);
}
