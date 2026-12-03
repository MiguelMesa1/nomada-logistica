import type { PoolClient } from "pg";
import { database } from "./database";
import { addDays, DEFAULT_VALID, normalize, summarize, type Creative, type Filters, type Issue, type Order, type Profile, type Run } from "./sales";
import { demoData, demoProfile } from "./demo";

export const demo = process.env.VERCEL_ENV !== "production" && !process.env.DATABASE_URL && !process.env.EFFI_API_KEY &&
  (process.env.NOMADA_DEMO === "true" || (process.env.NODE_ENV === "development" && process.env.NOMADA_DEMO !== "false"));
export { database };

export type Queryable = Pick<PoolClient, "query">;
export function isForeignKeyViolation(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "23503";
}

export const validStatuses = () => process.env.VALID_SALES_STATUSES?.split(",").map(normalize).filter(Boolean) ?? DEFAULT_VALID;
export function can(profile: Profile, permission: "sync" | "export" | "catalog") {
  return profile.role === "principal" || (profile.role === "analista" && profile[permission]);
}

export async function report(filters: Filters, profile: Profile) {
  const privileged = profile.role === "principal" || profile.role === "analista";
  if (demo) {
    const { orders, catalog, issues, runs } = demoData();
    return reportResult(orders, catalog, privileged ? issues : [], runs, runs[0], filters);
  }
  const days = Math.round((Date.parse(filters.to) - Date.parse(filters.from)) / 86400000) + 1;
  const from = addDays(filters.from, -days);
  const connection = await database().connect();
  try {
    await connection.query("begin isolation level repeatable read read only");
    const orders = await connection.query<Order>(`select id, to_char(date,'YYYY-MM-DD') as date, post, city,
      original_city as "originalCity", region, amount::float8 as amount, status, '' as updated
      from nomada.sales_orders where date between $1 and $2`, [from, filters.to]);
    const catalog = await connection.query<Creative>("select * from nomada.post_catalog order by id");
    const runs = await connection.query<Run>("select * from nomada.sync_runs order by at desc limit 20");
    const success = await connection.query<Run>("select * from nomada.sync_runs where status = 'exitosa' order by at desc limit 1");
    const latest = success.rows[0];
    const issues = privileged && latest ? (await connection.query<Issue>(
      "select kind, reference, detail from nomada.data_quality_issues where run_id=$1 order by kind, reference limit 250", [latest.id],
    )).rows : [];
    await connection.query("commit");
    return reportResult(orders.rows, catalog.rows, issues, runs.rows, latest, filters);
  } catch (error) {
    await connection.query("rollback");
    throw error;
  } finally {
    connection.release();
  }
}

function reportResult(orders: Order[], catalog: Creative[], issues: Issue[], runs: Run[], latest: Run | undefined, filters: Filters) {
  const options = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  return {
    summary: summarize(orders, catalog, filters, demo ? DEFAULT_VALID : validStatuses()),
    catalog, issues, runs, latest, demo,
    options: { city: options(orders.map((order) => order.city)), status: options(orders.map((order) => order.status)), campaign: options(catalog.map((item) => item.campaign)), post: options([...catalog.map((item) => item.id), ...orders.map((order) => order.post)]) },
  };
}

export async function users() {
  if (demo) return [
    demoProfile,
    { id: "demo-analista", name: "Mariana Vélez", role: "analista", active: true, export: true, sync: false, catalog: false } satisfies Profile,
    { id: "demo-visualizador", name: "Carlos Gómez", role: "visualizador", active: false, export: false, sync: false, catalog: false } satisfies Profile,
  ];
  return (await database().query<Profile>("select * from nomada.profiles order by name")).rows;
}

export async function audit() {
  if (demo) return [];
  return (await database().query<{ at: Date; actor: string; action: string; target: string }>("select at, actor, action, target from nomada.audit_logs order by id desc limit 25")).rows;
}
