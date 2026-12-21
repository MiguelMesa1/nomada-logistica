import { guideKey, type Guide, type MasterKey } from "./logistics";
import { effiRecipient, guidePackageFromEffi } from "./effi-guide-detail";
import { addDays, bogotaDate } from "./format";
import { database } from "./store";
import { readGoogleRanges } from "./google-sheets";

export const sourceIds = ["effi", "master"] as const;
export type SourceId = typeof sourceIds[number];

function cell(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return typeof value === "number" || typeof value === "string" ? String(value).trim() : "";
}

export function normalizeGuide(row: Record<string, unknown>, company: string, pending = new Set(["1"])): Guide {
  const get = (key: string) => cell(row, key);
  if (get("empresa") !== company) throw new Error("Empresa de guía inesperada");
  const created = new Date(get("fecha_trans").replace(" ", "T").replace(/^(.*\d:\d\d:\d\d)$/, "$1Z"));
  const state = get("est_guia_efficommerce");
  const number = get("guia");
  if (!Number.isFinite(created.valueOf()) || !["0", "1"].includes(get("vigente"))) throw new Error("Fecha o vigencia de guía inválida");
  return {
    id: guideKey(company, get("sucursal"), get("id")), number: number || get("id_transaccion") || get("id"), hasGuideNumber: Boolean(number),
    created: new Date(created.getTime() - 5 * 3600000).toISOString().replace("Z", "-05:00"), shipped: get("fecha_envio").slice(0, 10),
    expectedDelivery: get("fecha_entrega_esperada").slice(0, 10),
    final: get("fecha_estado_final").slice(0, 10), city: get("nombre_ciudad_destinatario"), origin: get("nombre_ciudad_remitente"),
    carrier: get("nombre_transportadora_efficommerce") || get("nombre_transportadora"),
    status: get("estado_efficommerce") || get("estado") || get("estado_transportadora"),
    state, active: get("vigente") === "1", pending: pending.has(state),
    relation: [get("prefijo_relacion_despacho"), get("id_relacion_despacho")].filter(Boolean).join("-"),
    dispatchRelation: get("sucursal_relacion_despacho") && get("id_relacion_despacho") ? get("sucursal_relacion_despacho") + ":" + get("id_relacion_despacho") : undefined,
    reference: [get("tipo_trans_ref"), get("prefijo_ref"), get("id_ref")].filter(Boolean).join(" "),
    remissionNumber: guidePackageFromEffi(row).remission?.number ?? "",
    returnNumber: get("guia_adicional"),
  };
}

async function fetchEffi() {
  const { EFFI_API_KEY: key, EFFI_COMPANY_ID: company } = process.env;
  if (!key || !company || !/^\d+$/.test(company)) throw new Error("Effi sin configurar");
  const configuredPending = (process.env.EFFI_PENDING_STATES ?? "").split(",").map((state) => state.trim()).filter(Boolean);
  const pending = new Set(configuredPending.length ? configuredPending : ["1"]);
  const days = Number(process.env.EFFI_LOOKBACK_DAYS ?? "30");
  if (!Number.isInteger(days) || days < 1 || days > 180) throw new Error("Ventana Effi inválida");
  const today = bogotaDate();
  const params = new URLSearchParams({ empresa: company, desde: addDays(today, 1 - days), hasta: today + " 23:59:59", por_pagina: "100" });
  const result = new Map<string, Guide>();
  const signal = AbortSignal.timeout(40000);
  for (let page = 1; page <= 100; page++) {
    params.set("pagina", String(page));
    const endpoint = "https://effi.com.co/api/guia_transporte?" + params;
    const request = () => fetch(endpoint, { headers: { Authorization: "Bearer " + key }, redirect: "error", cache: "no-store", signal });
    let response = await request();
    if (response.status === 429) {
      const wait = Number(response.headers.get("Retry-After") ?? "1");
      if (!Number.isFinite(wait) || wait < 0 || wait > 5) throw new Error("Cuota de Effi");
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      response = await request();
    }
    if (!response.ok) throw new Error("No se pudo leer Effi");
    const body = await response.json();
    const pages = Number(body.paginacion?.total_paginas);
    if (body.ok !== true || !Array.isArray(body.data) || !Number.isInteger(pages) || pages < 0 || Number(body.paginacion?.pagina) !== page) {
      throw new Error("Paginación Effi inválida");
    }
    for (const raw of body.data) {
      const guide = normalizeGuide(raw, company, pending);
      result.set(guide.id, { ...guide, recipient: effiRecipient(raw) });
    }
    if (page >= pages) return [...result.values()];
  }
  throw new Error("La carga Effi excede 100 páginas");
}

async function fetchMaster(): Promise<MasterKey> {
  const { MASTER_KEY_SHEET_ID, MASTER_KEY_RATE_RANGE, MASTER_KEY_PROGRESS_RANGE, MASTER_KEY_GOAL_RANGE, MASTER_KEY_PERIOD, MASTER_KEY_CUT_RANGE } = process.env;
  if (!MASTER_KEY_SHEET_ID || !MASTER_KEY_PERIOD || !MASTER_KEY_RATE_RANGE || !MASTER_KEY_PROGRESS_RANGE || !MASTER_KEY_GOAL_RANGE) {
    throw new Error("Master Key sin configurar");
  }
  const ranges = [MASTER_KEY_RATE_RANGE, MASTER_KEY_PROGRESS_RANGE, MASTER_KEY_GOAL_RANGE];
  if (MASTER_KEY_CUT_RANGE) ranges.push(MASTER_KEY_CUT_RANGE);
  const [rate, progress, goal, cut = ""] = (await readGoogleRanges(MASTER_KEY_SHEET_ID, ranges, true))
    .map((range) => String(range[0]?.[0] ?? "").trim());
  if (!rate || !progress || !goal || (MASTER_KEY_CUT_RANGE && !cut)) throw new Error("Master Key incompleto");
  return { rate, progress, goal, period: MASTER_KEY_PERIOD, at: cut, range: ranges.join(" · ") };
}

export async function syncLogistics(source: SourceId, actor: string): Promise<"ok" | "failed" | "busy"> {
  const connection = await database("sync").connect();
  try {
    await connection.query("begin");
    const locked = await connection.query<{ locked: boolean }>("select pg_try_advisory_xact_lock(171920, $1) as locked", [source === "effi" ? 1 : 2]);
    if (!locked.rows[0].locked) {
      await connection.query("rollback");
      return "busy";
    }
    await connection.query("savepoint before_source");
    try {
      let snapshot: MasterKey | null = null;
      if (source === "effi") {
        const guides = await fetchEffi();
        await connection.query(`with incoming as (
          select record->>'id' as id, record as payload from jsonb_array_elements($1::jsonb) as records(record)
        ), dated as (
          select i.id, i.payload || jsonb_build_object('stateSince', case
            when prior.payload->>'state' = i.payload->>'state' then
              coalesce(nullif(prior.payload->>'stateSince',''), to_char(prior.updated at time zone 'America/Bogota', 'YYYY-MM-DD'), $2::text)
            else $2::text end, 'stateSinceEstimated', true) as payload
          from incoming i left join logistica.guides prior on prior.id=i.id
        ) insert into logistica.guides(id,payload)
          select id,payload from dated
          on conflict(id) do update set payload=excluded.payload,updated=now()
          where logistica.guides.payload is distinct from excluded.payload`, [JSON.stringify(guides), bogotaDate()]);
      } else {
        snapshot = await fetchMaster();
      }
      await connection.query(`insert into logistica.sources(id,at,status,payload) values($1,now(),'ok',$2)
        on conflict(id) do update set at=excluded.at,status='ok',payload=excluded.payload`, [source, snapshot]);
      await connection.query("insert into logistica.audit(actor,action,target) values($1,'Sincronizó fuente',$2)", [actor, source]);
      await connection.query("commit");
      return "ok";
    } catch {
      await connection.query("rollback to savepoint before_source");
      await connection.query(`insert into logistica.sources(id,status) values($1,'failed')
        on conflict(id) do update set status='failed'`, [source]);
      await connection.query("insert into logistica.audit(actor,action,target) values($1,'Falló la sincronización',$2)", [actor, source]);
      await connection.query("commit");
      return "failed";
    }
  } catch (error) {
    await connection.query("rollback");
    throw error;
  } finally {
    connection.release();
  }
}
