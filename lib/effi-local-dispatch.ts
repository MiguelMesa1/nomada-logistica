import { guideKey, localDispatchPattern } from "./logistics.ts";
import { effiHeaders, textValue } from "./effi-return-indicator.ts";

type Destination = "Bogotá" | "Soacha";
const localCity = new RegExp(localDispatchPattern);

export function matchesLocalDestination(name: string, city: Destination) {
  const normalize = (value: string) => value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return localCity.exec(normalize(name))?.[1] === normalize(city);
}

export async function localDispatchTotals(from: string, to: string, company: string, request = fetch) {
  if (!/^\d+$/.test(company)) throw new Error("Empresa de Effi sin configurar");
  const params = new URLSearchParams({ empresa: company, vigente: "1", desde: "2020-01-01",
    hasta: to + " 23:59:59", envio_desde: from, envio_hasta: to, por_pagina: "100" });
  const signal = AbortSignal.timeout(40000);
  const seen = new Set<string>();
  const totals = { "Bogotá": 0, "Soacha": 0 };
  let pages = 1;
  let total = 0;
  for (let page = 1; page <= pages; page++) {
    params.set("pagina", String(page));
    const response = await request("https://effi.com.co/api/guia_transporte?" + params,
      { headers: effiHeaders(), redirect: "error", cache: "no-store", signal });
    if (!response.ok) throw new Error("Effi no respondió");
    const body = await response.json();
    const meta = body.paginacion;
    if (body.ok !== true || !Array.isArray(body.data) || Number(meta?.pagina) !== page ||
      !/^\d+$/.test(String(meta.total)) || !/^\d+$/.test(String(meta.total_paginas))) throw new Error("Página de Effi incompleta");
    if (page === 1) {
      pages = Number(meta.total_paginas);
      total = Number(meta.total);
    } else if (Number(meta.total_paginas) !== pages || Number(meta.total) !== total) throw new Error("El listado cambió");
    for (const row of body.data) {
      const id = guideKey(textValue(row.empresa), textValue(row.sucursal), textValue(row.id));
      if (seen.has(id)) throw new Error("Paginación de Effi inconsistente");
      seen.add(id);
      const date = textValue(row.fecha_envio).slice(0, 10);
      if (textValue(row.empresa) !== company || textValue(row.vigente) !== "1" || date < from || date > to) continue;
      const destination = textValue(row.nombre_ciudad_destinatario);
      if (matchesLocalDestination(destination, "Bogotá")) totals["Bogotá"]++;
      else if (matchesLocalDestination(destination, "Soacha")) totals.Soacha++;
    }
  }
  if (seen.size !== total) throw new Error("Consulta de Effi incompleta");
  return totals;
}
