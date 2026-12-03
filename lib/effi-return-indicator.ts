type Row = Record<string, unknown>;
const effi = "https://effi.com.co";
export const textValue = (v: unknown) => typeof v === "string" || typeof v === "number" ? String(v).slice(0, 150) : "";
export const metric = (value: unknown) => {
  if (!textValue(value).trim()) throw new Error("Indicador Effi incompleto");
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error("Indicador Effi inválido");
  return number;
};

export function effiHeaders(apiKey = process.env.EFFI_API_KEY) {
  if (!apiKey) throw new Error("Effi sin configurar");
  return { Authorization: "Bearer " + apiKey };
}

type McpResult = { result?: { protocolVersion?: string; isError?: boolean; content?: { text?: string }[]; structuredContent?: Row } };

export type CarrierReturn = { name: string; guides: number; returned: number; rate: number };

export function carrierReturns(graphs: unknown): CarrierReturn[] | undefined {
  const { transportadora: totals, transportadora_estado: states } = (graphs ?? {}) as {
    transportadora?: { categorias?: unknown[]; valores?: unknown[] };
    transportadora_estado?: { categorias?: unknown[]; series?: { id: unknown; datos?: unknown[] }[] };
  };
  const names = totals?.categorias;
  const counts = totals?.valores;
  const stateNames = states?.categorias;
  const returned = Array.isArray(states?.series) ? states.series.find((series) => textValue(series?.id) === "5")?.datos : undefined;
  if (!Array.isArray(names) || !Array.isArray(counts) || !Array.isArray(stateNames) || !Array.isArray(returned) ||
    names.length !== counts.length || stateNames.length !== returned.length) return undefined;
  const byName = new Map(stateNames.map((name, index) => [textValue(name).trim().toLocaleLowerCase("es-CO"), returned[index]]));
  return names.flatMap((value, index) => {
    const name = textValue(value).trim();
    const count = byName.get(name.toLocaleLowerCase("es-CO"));
    if (!name || !textValue(count).trim() || !textValue(counts[index]).trim()) return [];
    const guides = Number(counts[index]);
    const returns = Number(count);
    return Number.isSafeInteger(guides) && guides > 0 && Number.isSafeInteger(returns) && returns >= 0 && returns <= guides
      ? [{ name, guides, returned: returns, rate: returns / guides * 100 }] : [];
  });
}

export async function fetchReturnIndicator(from: string, to: string, apiKey?: string) {
  const requestHeaders = new Headers({ ...effiHeaders(apiKey), "Content-Type": "application/json", Accept: "application/json, text/event-stream" });
  const signal = AbortSignal.timeout(14000);
  const call = async (method: string, params: Row, id: number) => {
    const response = await fetch(effi + "/mcp", {
      method: "POST", headers: requestHeaders, signal, redirect: "error", cache: "no-store",
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!response.ok) throw new Error("MCP Effi HTTP " + response.status);
    const payload: McpResult = await response.json();
    if (!payload.result || payload.result.isError) throw new Error("Herramienta MCP Effi fallida");
    return { response, result: payload.result };
  };
  const init = await call("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "Nómada Logística", version: "1.0" } }, 1);
  const session = init.response.headers.get("mcp-session-id");
  if (session) requestHeaders.set("Mcp-Session-Id", session);
  requestHeaders.set("MCP-Protocol-Version", init.result.protocolVersion ?? "2025-03-26");
  const { result } = await call("tools/call", { name: "indicadores", arguments: { bloque: "logistica", desde: from, hasta: to } }, 2);
  const value = result.structuredContent ?? JSON.parse(result.content?.find(({ text }) => text)?.text ?? "{}");
  if (value.disponible !== true || value.desde !== from || value.hasta !== to) throw new Error("Corte Effi no disponible");
  const inProgress = textValue(value.kpis.en_proceso) ? metric(value.kpis.en_proceso) : undefined;
  return { rate: metric(value.kpis.pct_devoluciones), returned: metric(value.kpis.devoluciones),
    guides: metric(value.kpis.guias_effi), from, to, updated: textValue(value.ultima_carga),
    inProgress, carriers: carrierReturns(value.graficos),
    source: value.fuente === "tiempo_real" ? "Consulta en tiempo real" : "Indicadores de Effi", stale: value.desactualizado === true };
}
