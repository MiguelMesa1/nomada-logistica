import { existsSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { unstable_cache } from "next/cache";
import { defaultDestinationCarriers, destinationCarriers, destinationCatalogPath, destinationCoverage, useRecoveredDestinationCatalog } from "./destination-coverage";
import { destinationCatalogSource } from "./operational-assets";
import { database, demo } from "./store";

const destinationId = (carrier: string) => "destinos:transportadora:" + carrier;
const demoSettings = globalThis as typeof globalThis & { nomadaDestinationCarriers?: Set<string> };
const demoCarriers = () => demoSettings.nomadaDestinationCarriers ??= new Set(defaultDestinationCarriers);
const defaults: readonly string[] = defaultDestinationCarriers;
const unpackCatalog = promisify(gunzip);
let catalogLoad: Promise<void> | undefined;

async function loadPrivateCatalog() {
  const { rows } = await database().query<{ packed: Buffer }>(`select decode(payload->>'gzip','base64') as packed
    from logistica.sources where id=$1 and status='ok'`, [destinationCatalogSource]);
  if (!rows[0]?.packed) return;
  const content = await unpackCatalog(rows[0].packed, { maxOutputLength: 128 * 1024 * 1024 });
  const dir = await mkdtemp(path.join(tmpdir(), "nomada-destinos-"));
  const file = path.join(dir, "destinos.sqlite");
  try {
    await writeFile(file, content, { mode: 0o600 });
    useRecoveredDestinationCatalog(file);
  } catch (error) {
    await rm(file, { force: true });
    throw error;
  }
}

export async function availableDestinationCarriers() {
  if (!demo && process.env.DATABASE_URL && !existsSync(destinationCatalogPath())) {
    catalogLoad ??= loadPrivateCatalog().catch(() => {}).finally(() => { catalogLoad = undefined; });
    await catalogLoad;
  }
  return destinationCarriers();
}

export async function enabledDestinationCarriers() {
  const available = await availableDestinationCarriers();
  if (!available.length) return available;
  if (demo) return available.filter((carrier) => demoCarriers().has(carrier));
  const { rows } = await database().query<{ id: string; enabled: boolean }>(
    "select id, payload->'enabled' as enabled from logistica.sources where id=any($1::text[])",
    [available.map(destinationId)],
  );
  const settings = new Map(rows.map(({ id, enabled }) => [id, enabled]));
  return available.filter((carrier) => settings.get(destinationId(carrier)) ?? defaults.includes(carrier));
}

const cachedCarrierCoverage = unstable_cache(async (carrier: string, _catalogVersion: string) =>
  destinationCoverage(new URLSearchParams({ transportadora: carrier }), [carrier]),
["nomada-destinos-transportadora-v7"], { revalidate: 86400 });

export async function warmDestinationCarrier(carrier: string) {
  const { mtimeMs, size } = statSync(destinationCatalogPath());
  return cachedCarrierCoverage(carrier, mtimeMs + ":" + size);
}

export async function coverageForDestinations(query: URLSearchParams, enabled: string[]) {
  const carrier = query.get("transportadora");
  const defaultQuery = [...query].every(([key, value]) => key === "modulo" || key === "aviso" || key === "transportadora" ||
    key === "origen" && value === "Bogotá");
  if (defaultQuery && carrier && enabled.includes(carrier)) {
    const cached = await warmDestinationCarrier(carrier).catch(() => null);
    if (cached) {
      const { sources, carriers, catalogEntries } = destinationCoverage(new URLSearchParams(), enabled);
      return { ...cached, sources, carriers, catalogEntries };
    }
  }
  return destinationCoverage(query, enabled);
}

export async function saveDestinationCarrier(carrier: string, enabled: boolean, actor: string) {
  if (demo) {
    if (enabled) demoCarriers().add(carrier);
    else demoCarriers().delete(carrier);
    return true;
  }
  const result = await database().query(`with authorized as materialized (
    select id from logistica.users where id=$1 and active and (role='administrador' or 'administrador'=any(extra_roles)) for share
  ), saved as (
    insert into logistica.sources(id,at,status,payload)
    select $2,now(),'ok',jsonb_build_object('enabled', $3::boolean) from authorized
    on conflict(id) do update set at=excluded.at, status=excluded.status, payload=excluded.payload returning id
  )
  insert into logistica.audit(actor,action,target)
  select $1::uuid::text, $4, $5 from saved`,
  [actor, destinationId(carrier), enabled, enabled ? "Habilitó transportadora contraentrega" : "Deshabilitó transportadora contraentrega", carrier]);
  return Boolean(result.rowCount);
}
