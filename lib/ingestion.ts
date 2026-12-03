import { normalize, validDate, type Creative, type Issue, type Order } from "./sales.ts";

type Cell = string | number | boolean;
export type Sheet = Cell[][];
const text = (value: Cell | undefined) => String(value ?? "").trim();

function sheetRows(sheet: Sheet, required: string[]) {
  const headers = (sheet[0] ?? []).map((cell) => normalize(text(cell)));
  if (required.some((name) => !headers.includes(name)) || new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) {
    throw new Error("Encabezados de origen inválidos");
  }
  return sheet.slice(1).map((cells, index) => ({ index: index + 2, cells }))
    .filter(({ cells }) => cells.some((value) => text(value)))
    .map(({ cells, index }) => ({ index, get: (name: string) => cells[headers.indexOf(name)] }));
}

function commercialDate(value: Cell | undefined): string {
  if (typeof value === "number" && value >= 1 && value < 2958466) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  return text(value);
}

function amount(value: Cell | undefined) {
  if (typeof value === "number") return value;
  const input = text(value).replace(/^(?:COP|\$)\s*/i, "");
  if (/^\d+(?:[.,]\d{1,2})?$/.test(input)) return Number(input.replace(",", "."));
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(input)) return Number(input.replaceAll(".", "").replace(",", "."));
  return NaN;
}

function updatedAt(value: Cell | undefined) {
  if (typeof value === "number") {
    return value >= 1 && value < 2958466 ?
      new Date(Date.UTC(1899, 11, 30, 5) + value * 86400000).toISOString() : "";
  }
  const input = text(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(input) ||
    !validDate(input.slice(0, 10)) || !Number.isFinite(Date.parse(input))) return "";
  return new Date(input).toISOString();
}

export function parseSheets(sales: Sheet, catalogSheet: Sheet, aliasSheet?: Sheet) {
  const catalog = new Map<string, Creative>();
  const aliases = new Map<string, { city: string; region: string }>();
  const issues: Issue[] = [];
  const candidates = new Map<string, Order[]>();
  const rows = sheetRows(sales, ["pedido_id", "fecha_venta", "post_id", "ciudad", "valor_total", "estado"]);
  for (const { get, index } of sheetRows(catalogSheet, ["post_id", "nombre_creativo"])) {
    const id = text(get("post_id"));
    const active = normalize(text(get("activo")));
    if (!id || typeof get("post_id") !== "string" || catalog.has(id) || !["", "true", "false", "si", "no", "1", "0", "activo", "inactivo"].includes(active)) {
      throw new Error(`Catálogo inválido en la fila ${index}`);
    }
    catalog.set(id, { id, name: text(get("nombre_creativo")), campaign: text(get("campana")), product: text(get("producto")), active: !["false", "no", "0", "inactivo"].includes(active) });
  }
  if (aliasSheet) {
    for (const { get, index } of sheetRows(aliasSheet, ["alias", "ciudad_canonica", "departamento"])) {
      const alias = normalize(text(get("alias")));
      const city = text(get("ciudad_canonica"));
      const region = text(get("departamento"));
      const key = `${alias}|${normalize(region)}`;
      if (!alias || !city || !region || aliases.has(key)) throw new Error(`Alias inválido en la fila ${index}`);
      aliases.set(key, { city, region });
      const regionless = `${alias}|`;
      aliases.set(regionless, aliases.has(regionless) ? { city: "", region: "" } : { city, region });
    }
  }
  for (const { get, index } of rows) {
    const id = text(get("pedido_id"));
    const date = commercialDate(get("fecha_venta"));
    const post = text(get("post_id"));
    const status = normalize(text(get("estado")));
    const value = amount(get("valor_total"));
    const originalCity = text(get("ciudad"));
    const inputRegion = text(get("departamento"));
    const alias = normalize(originalCity);
    const match = aliases.get(`${alias}|${normalize(inputRegion)}`);
    const updated = text(get("actualizado_en"));
    const updatedDate = updatedAt(get("actualizado_en"));
    if (!id || !validDate(date) || !status || !Number.isFinite(value) || value < 0 ||
      !Number.isSafeInteger(Math.round(value * 100)) || (updated && !updatedDate) || (post && typeof get("post_id") !== "string")) {
      issues.push({ kind: "Fila inválida", reference: `Fila ${index}`, detail: "Revisar ID, fecha, estado, Post ID o importe" });
      continue;
    }
    const city = aliasSheet ? match?.city || "" : originalCity;
    const region = match?.region || inputRegion;
    const order = { id, date, post, city, region, originalCity, status, amount: Math.round(value * 100) / 100, updated: updatedDate };
    const versions = candidates.get(id);
    if (versions) versions.push(order);
    else candidates.set(id, [order]);
  }
  const orders: Order[] = [];
  for (const [id, versions] of candidates) {
    const sorted = versions.sort((a, b) => b.updated.localeCompare(a.updated));
    const latest = sorted[0];
    if (sorted.length > 1) {
      const tied = sorted.some((entry) => entry.updated === latest.updated && JSON.stringify(entry) !== JSON.stringify(latest));
      issues.push({ kind: "Pedido duplicado", reference: id, detail: tied ? "Versiones incompatibles. Se conserva la carga anterior del pedido." : "Se conserva una sola versión del pedido." });
      if (tied) continue;
    }
    if (!latest.post || !catalog.has(latest.post)) issues.push({
      kind: latest.post ? "Post ID sin catálogo" : "Sin atribución", reference: id, detail: latest.post || "Post ID vacío",
    });
    if (!latest.city) issues.push({ kind: "Ciudad por normalizar", reference: id, detail: latest.originalCity || "Ciudad vacía" });
    orders.push(latest);
  }
  return { orders, catalog: [...catalog.values()], issues, received: rows.length };
}
