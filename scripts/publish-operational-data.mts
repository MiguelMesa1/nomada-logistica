import { copyFile, mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Pool } from "pg";
import { destinationCatalogSource, warehousePlanSource } from "../lib/operational-assets.ts";
import { warehouseCategories, type WarehouseZone } from "../lib/warehouse-plan.ts";

const mode = process.argv[2];
if (mode !== "--check" && mode !== "--publish") throw new Error("Indica --check o --publish.");

const zones: WarehouseZone[] = JSON.parse(await readFile("data/plano-bodega.json", "utf8"));
if (!Array.isArray(zones) || !zones.length || new Set(zones.map(({ id }) => id)).size !== zones.length || zones.some((zone) =>
  !zone.id || !zone.name || !zone.short || !Object.hasOwn(warehouseCategories, zone.category) || zone.box?.length !== 4 ||
  !zone.box.every(Number.isFinite) || !Array.isArray(zone.contents) || !zone.contents.every((item) => typeof item === "string"))) {
  throw new Error("El plano operativo es inválido.");
}

const dir = await mkdtemp(path.join(tmpdir(), "nomada-publicacion-"));
const file = path.join(dir, "destinos.sqlite");
try {
  await copyFile("data/destinos.sqlite", file);
  const catalog = new DatabaseSync(file);
  let entries;
  try {
    // Limit the copy to the carriers and sheets that the portal can actually show.
    catalog.exec(`
      delete from sources where carrier='Servientrega' or (carrier='Coordinadora' and name<>'COORDINADORA CON RECAUDO');
      delete from routes where source not in (select id from sources);
      delete from attributes where id not in (select attributes from routes);
      delete from places where id not in (select origin from routes union select destination from routes);
      vacuum;
    `);
    if (catalog.prepare("pragma quick_check").get()?.quick_check !== "ok") throw new Error("El catálogo operativo es inválido.");
    entries = catalog.prepare("select count(*) as total from routes where payment<>0").get()?.total;
    if (!entries) throw new Error("El catálogo no contiene información de recaudo.");
  } finally {
    catalog.close();
  }
  const packed = await promisify(gzip)(await readFile(file));
  if (mode === "--publish") {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL sin configurar.");
    const db = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 8000, statement_timeout: 30000 });
    try {
      const result = await db.query(`insert into logistica.sources(id, at, status, payload) values
        ($1, now(), 'ok', $2::jsonb), ($3, now(), 'ok', jsonb_build_object('gzip', encode($4::bytea,'base64')))
        on conflict(id) do update set at=excluded.at, status=excluded.status, payload=excluded.payload`,
        [warehousePlanSource, JSON.stringify(zones), destinationCatalogSource, packed]);
      if (result.rowCount !== 2) throw new Error("No se guardaron las dos fuentes operativas.");
      const { rows: [verified] } = await db.query<{ zones: number; matches: boolean }>(`select
        (select jsonb_array_length(payload) from logistica.sources where id=$1) as zones,
        (select decode(payload->>'gzip','base64')=$3::bytea from logistica.sources where id=$2) as matches`,
        [warehousePlanSource, destinationCatalogSource, packed]);
      if (verified?.zones !== zones.length || !verified.matches) throw new Error("El contenido guardado no coincide.");
    } finally {
      await db.end();
    }
  }
  console.log(`${mode === "--publish" ? "Guardados y verificados" : "Verificados"} ${zones.length} zonas y ${entries} registros con modalidad de recaudo.`);
} finally {
  await rm(file, { force: true });
  await rmdir(dir);
}
