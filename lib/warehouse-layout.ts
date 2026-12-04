import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { warehouseZones, type WarehouseZone } from "./warehouse-plan";
import { warehousePlanSource } from "./operational-assets";
import { database, demo } from "./store";

export async function warehouseLayout(): Promise<readonly WarehouseZone[]> {
  const file = path.join(process.cwd(), "data", "plano-bodega.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as WarehouseZone[];
  if (demo) return warehouseZones;
  const { rows } = await database().query<{ payload: WarehouseZone[] }>(
    "select payload from logistica.sources where id=$1 and status='ok'", [warehousePlanSource]);
  return rows[0]?.payload ?? [];
}
