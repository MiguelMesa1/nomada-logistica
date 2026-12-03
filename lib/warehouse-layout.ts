import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { warehouseZones, type WarehouseZone } from "./warehouse-plan";

export function warehouseLayout(): readonly WarehouseZone[] {
  const file = path.join(process.cwd(), "data", "plano-bodega.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as WarehouseZone[] : warehouseZones;
}
