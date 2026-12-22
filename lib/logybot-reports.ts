import { validDate } from "./format.ts";
import type { Module } from "./logistics.ts";

export const reportTypes = {
  abiertas: ["alertas", "Guías abiertas en tránsito, novedad, reparto o retiro en oficina"],
  tasa: ["devoluciones", "Tasa oficial de devolución"],
  despachadas: ["guias", "Guías despachadas"],
  entregas: ["destinos", "Guías entregadas por fecha de entrega"],
  creadas: ["guias", "Guías vigentes por fecha de creación"],
  pedidos: ["destinos", "Pedidos con guía vigente creada en el período"],
  envios: ["destinos", "Guías vigentes por fecha de envío"],
  novedades: ["novedades", "Novedades pendientes registradas"],
  errores: ["errores", "Errores de empaque registrados"],
  pqrs: ["pqrs", "Casos de Movimientos trans registrados"],
  cambios: ["cambios", "Cambios de producto registrados"],
  relaciones: ["guias", "Relaciones de despacho vigentes"],
  devueltas: ["devoluciones", "Guías devueltas por fecha de estado final"],
} as const satisfies Record<string, readonly [Module, string]>;
export type ReportType = keyof typeof reportTypes;
export const dimensions = ["ciudad", "transportadora", "estado", "motivo", "ruta"] as const;
type Dimension = typeof dimensions[number];
export type ReportRow = Partial<Record<Dimension, string>> & { documentos?: number };
export type ReportPlan = { tipo: ReportType; desde: string; hasta: string; grupo: Dimension | "";
  ciudad: string; transportadora: string; estado: string; motivo: string; ruta: string };
export const noveltyReportStates: Record<string, string> = {
  "Pendiente de solución": "1", "Pendiente de aprobación": "2", "Solucionada": "3",
  "Cerrada por estado final de guía": "4", "Cerrada por nueva novedad": "5", "Cerrada por nuevo estado sin novedad": "6",
};
const fields: Record<ReportType, readonly Dimension[]> = {
  abiertas: ["ciudad","transportadora","estado"], tasa: [],
  despachadas: ["ciudad", "transportadora"], entregas: ["ciudad", "transportadora"], devueltas: ["ciudad", "transportadora"],
  creadas: ["ciudad", "transportadora", "estado"], pedidos: ["ciudad", "transportadora"], envios: ["ciudad", "transportadora", "estado"],
  novedades: ["ciudad", "transportadora", "motivo", "estado"], errores: ["estado"], pqrs: ["estado"], cambios: ["estado"], relaciones: ["ruta"],
};
const textFields = ["desde","hasta", ...dimensions];
export const reportFormat = {
  type: "json_schema", name: "consulta_logistica", strict: true,
  schema: { type: "object", additionalProperties: false, required: ["tipo","grupo", ...textFields],
    properties: { tipo: { type: "string", enum: [...Object.keys(reportTypes), "procedimiento", "aclarar", "ajena"] },
      grupo: { type: "string", enum: ["", ...dimensions] },
      ...Object.fromEntries(textFields.map((k) => [k, { type: "string" }])) } },
} as const;

export const reportClarification = "¿Qué quieres medir y en qué período? Puedo distinguir entregas, novedades de transportadora, devoluciones, errores de empaque, cambios y casos de Movimientos trans. Por ejemplo: «Entregas de ayer por transportadora».";

export function uniqueOrderRows(rows: readonly { key: string; created: string; ciudad: string; transportadora: string }[]): ReportRow[] {
  const orders = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    if (!row.key) continue;
    const current = orders.get(row.key);
    if (!current || row.created > current.created) orders.set(row.key, row);
  }
  return [...orders.values()].map(({ ciudad, transportadora }) => ({ ciudad, transportadora }));
}

export function readReportPlan(raw: unknown, today: string) {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  if (["procedimiento","aclarar","ajena"].includes(String(p.tipo))) return p.tipo as "procedimiento"|"aclarar"|"ajena";
  if (typeof p.tipo !== "string" || !Object.hasOwn(reportTypes, p.tipo)) return null;
  const allowed = fields[p.tipo as ReportType];
  if (!textFields.every((k) => typeof p[k] === "string" && (p[k] as string).length <= 100) ||
      !(p.grupo === "" || allowed.includes(p.grupo as Dimension)) || dimensions.some((k) => p[k] && !allowed.includes(k))) return null;
  const plan = p as ReportPlan;
  if (!validDate(plan.desde) || !validDate(plan.hasta) || plan.desde < "2020-01-01" || plan.hasta > today ||
      plan.desde > plan.hasta || Date.parse(plan.hasta) - Date.parse(plan.desde) > 365 * 86400000) return null;
  if (plan.tipo === "abiertas" && (plan.desde !== today || plan.hasta !== today)) return null;
  if (plan.tipo === "novedades" && plan.estado && !Object.hasOwn(noveltyReportStates, plan.estado)) return null;
  return plan;
}

const normalized = (s: string) => s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function carrierKey(value: string) {
  const head = normalized(value.split("|")[0]);
  if (/^inter ?rapidisimo\b/.test(head)) return "inter rapidisimo";
  if (/^envia(?: (?:colvanes|efficommerce|effi))?$/.test(head)) return "envia";
  return head.replace(/ (?:efficommerce|effi)$/, "");
}

function matches(value: string, wanted: string, dimension: Dimension) {
  if (dimension === "transportadora") return carrierKey(value) === carrierKey(wanted);
  const v = normalized(value), w = normalized(wanted);
  const alias = (name: string) => ({abiertos:"abierto",cerrados:"cerrado",corregidos:"corregido",detectados:"detectado",entregadas:"entregada a destino", "en oficina":"disponible para retiro en oficina", "en novedad":"novedad"} as Record<string,string>)[name] ?? name;
  return alias(v) === alias(w) || (dimension === "ciudad" && /^bogota(?: d c)?$/.test(w) && (v === "bogota" || v.startsWith("bogota d c")));
}

export function formatReport(plan: ReportPlan, rows: ReportRow[], source: string) {
  const filters = dimensions.filter((d) => plan[d]);
  const selected = rows.filter((r) => filters.every((d) => matches(r[d] || "", plan[d], d)));
  const title = plan.tipo === "novedades" && (plan.estado || plan.grupo === "estado") ? "Novedades registradas en Effi" : reportTypes[plan.tipo][1];
  const lines = [title + ": " + selected.length.toLocaleString("es-CO") + ".",
    [plan.desde === plan.hasta ? plan.desde : plan.desde + " al " + plan.hasta, ...filters.map((d) => d + " · " + plan[d])].join(" | ")];
  if (plan.tipo === "relaciones") lines.push("Documentos de esta empresa en las relaciones: " + selected.reduce((n, r) => n + (r.documentos ?? 0), 0) + ".");
  if (plan.tipo === "pedidos") lines.push("Cada remisión de venta se cuenta una vez, usando el destino de su guía vigente más reciente creada en ese período.");
  if (plan.grupo && selected.length) {
    const groups = new Map<string, number>();
    for (const row of selected) { const name = row[plan.grupo] || "Sin dato"; groups.set(name,(groups.get(name) ?? 0) + 1); }
    const sorted = [...groups].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0],"es"));
    lines.push(...sorted.slice(0,12).map(([name,n]) => name + " · " + n));
    if (sorted.length > 12) lines.push("Otros grupos · " + sorted.slice(12).reduce((n,g) => n + g[1],0));
  }
  if (plan.tipo === "pqrs" || plan.tipo === "errores" || plan.tipo === "cambios" || plan.tipo === "creadas" || plan.tipo === "envios" || plan.tipo === "novedades") {
    if (plan.estado || plan.grupo === "estado") lines.push("Estado actual de los registros del período.");
  }
  lines.push("Fuente · " + source);
  return lines.join("\n");
}
