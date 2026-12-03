export type Order = {
  id: string; date: string; post: string; city: string; originalCity: string;
  region: string; amount: number; status: string; updated: string;
};
export type Creative = { id: string; name: string; campaign: string; product: string; active: boolean };
export type Issue = { kind: string; reference: string; detail: string };
export type Run = { id: string; at: string; status: "exitosa" | "fallida"; received: number; accepted: number; errors: number; duration: number };
export type Filters = { from: string; to: string; post: string; city: string; status: string; campaign: string; query: string; grain: "day" | "week" | "month" };
export type Role = "principal" | "analista" | "comercial" | "visualizador";
export type Profile = { id: string; name: string; role: Role; active: boolean; export: boolean; sync: boolean; catalog: boolean };
export type Metric = { id: string; orders: number; revenue: number; ticket: number; share: number };

export const DEFAULT_VALID = ["confirmado", "pagado", "entregado"];
export const roleNames: Record<Role, string> = {
  principal: "Administrador principal", analista: "Analista", comercial: "Comercial", visualizador: "Visualizador",
};
export const normalize = (value: string) => value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const isoDate = (date: Date) => date.toISOString().slice(0, 10);
export function bogotaDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  return ["year", "month", "day"].map((part) => parts.find((item) => item.type === part)?.value).join("-");
}
export function addDays(date: string, days: number) {
  const result = new Date(date + "T00:00:00Z");
  result.setUTCDate(result.getUTCDate() + days);
  return isoDate(result);
}
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && isoDate(new Date(value)) === value;
}
export function readFilters(params: Record<string, string | string[] | undefined>, today = bogotaDate()): Filters {
  const get = (key: string) => typeof params[key] === "string" ? params[key].slice(0, 150) : "";
  const supportedDate = (value: string) => value >= "1900-01-01" && value <= "2099-12-31" && validDate(value);
  const to = supportedDate(get("to")) ? get("to") : today;
  const from = supportedDate(get("from")) && get("from") <= to ? get("from") : addDays(to, -29);
  const grain = get("grain");
  const span = Date.parse(to) - Date.parse(from);
  const resolution = grain === "month" || span > 86400000 * 365 * 3 ? "month" :
    grain === "week" || span > 86400000 * 366 ? "week" : "day";
  return { from, to, grain: resolution, post: get("post"), city: get("city"), status: get("status"), campaign: get("campaign"), query: get("query") };
}

function metricRows(groups: Map<string, { orders: number; revenue: number }>, count: number) {
  return Array.from(groups, ([id, row]) => ({
    id, ...row, revenue: row.revenue / 100, ticket: row.orders ? row.revenue / 100 / row.orders : 0,
    share: count ? row.orders / count : 0,
  })).sort((a, b) => b.orders - a.orders || b.revenue - a.revenue || a.id.localeCompare(b.id, "es"));
}

export function summarize(orders: Order[], catalog: Creative[], filters: Filters, valid: string[]) {
  const creatives = new Map(catalog.map((item) => [item.id, item]));
  const statuses = new Set(valid);
  const days = Math.round((Date.parse(filters.to) - Date.parse(filters.from)) / 86400000) + 1;
  const previousTo = addDays(filters.from, -1);
  const previousFrom = addDays(filters.from, -days);
  const search = normalize(filters.query);
  const posts = new Map<string, { orders: number; revenue: number }>();
  const cities = new Map<string, { orders: number; revenue: number }>();
  const regions = new Map<string, { orders: number; revenue: number }>();
  const trend = new Map<string, { orders: number; revenue: number }>();
  const destinationsByPost = new Map<string, Map<string, { orders: number; revenue: number }>>();
  const previousPosts = new Map<string, number>();
  const totals = { registered: 0, orders: 0, revenue: 0, ticket: 0, unattributed: 0, cancelled: 0, returned: 0 };
  const previous = { registered: 0, orders: 0, revenue: 0, ticket: 0 };
  const matchCreative = (id: string) => {
    const creative = creatives.get(id);
    return (!filters.post || (filters.post === "~" ? !id : id === filters.post)) &&
      (!filters.campaign || creative?.campaign === filters.campaign) &&
      (!search || normalize([id || "Sin atribución", creative?.name, creative?.campaign, creative?.product].join(" ")).includes(search));
  };
  const add = (map: Map<string, { orders: number; revenue: number }>, key: string, amount: number) => {
    const group = map.get(key) ?? { orders: 0, revenue: 0 };
    group.orders++;
    group.revenue += amount;
    map.set(key, group);
  };
  const bucket = (date: string) => filters.grain === "month" ? date.slice(0, 7) + "-01" :
    filters.grain === "week" ? addDays(date, -((new Date(date).getUTCDay() + 6) % 7)) : date;
  for (const creative of catalog) {
    if (matchCreative(creative.id)) posts.set(creative.id, { orders: 0, revenue: 0 });
  }
  let date = bucket(filters.from);
  while (date <= filters.to) {
    trend.set(date, { orders: 0, revenue: 0 });
    date = filters.grain === "month" ? isoDate(new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 1))) :
      addDays(date, filters.grain === "week" ? 7 : 1);
  }
  for (const order of orders) {
    if (order.date < previousFrom || order.date > filters.to || !matchCreative(order.post)) continue;
    if ((filters.city && order.city !== filters.city) || (filters.status && order.status !== filters.status)) continue;
    const accepted = statuses.has(order.status);
    const cents = Math.round(order.amount * 100);
    if (order.date <= previousTo) {
      previous.registered++;
      if (accepted) {
        previous.orders++;
        previous.revenue += cents;
        previousPosts.set(order.post, (previousPosts.get(order.post) ?? 0) + 1);
      }
      continue;
    }
    totals.registered++;
    if (order.status === "cancelado") totals.cancelled++;
    if (order.status === "devuelto") totals.returned++;
    if (!accepted) continue;
    totals.orders++;
    totals.revenue += cents;
    if (!order.post) totals.unattributed++;
    const city = order.city || "Por normalizar";
    add(posts, order.post, cents);
    add(cities, city, cents);
    add(regions, order.region || "Por normalizar", cents);
    add(trend, bucket(order.date), cents);
    const destinations = destinationsByPost.get(order.post) ?? new Map();
    add(destinations, city, cents);
    destinationsByPost.set(order.post, destinations);
  }
  totals.revenue /= 100;
  previous.revenue /= 100;
  totals.ticket = totals.orders ? totals.revenue / totals.orders : 0;
  previous.ticket = previous.orders ? previous.revenue / previous.orders : 0;
  return {
    totals, previous, previousFrom, previousTo, trend: Array.from(trend, ([date, row]) => ({ date, orders: row.orders, revenue: row.revenue / 100 })),
    cities: metricRows(cities, totals.orders), regions: metricRows(regions, totals.orders),
    posts: metricRows(posts, totals.orders).map((row) => ({
      ...row, name: creatives.get(row.id)?.name || (row.id ? "Sin catalogar" : "Sin atribución"),
      campaign: creatives.get(row.id)?.campaign || "", active: creatives.get(row.id)?.active,
      previous: previousPosts.get(row.id) ?? 0,
      cities: metricRows(destinationsByPost.get(row.id) ?? new Map(), row.orders).slice(0, 5),
    })),
  };
}

export type Summary = ReturnType<typeof summarize>;
export const number = (value: number) => new Intl.NumberFormat("es-CO").format(value);
export const money = (value: number) => "$ " + new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(value);
export const percent = (value: number) => new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 1 }).format(value);

export function csv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = typeof value === "string" && /^[\s]*[=+\-@\t\r]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
