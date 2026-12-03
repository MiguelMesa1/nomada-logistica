export const warehouseCategories = {
  operacion: "Operación",
  estantes: "Estantes",
  kits: "Kits y repuestos",
  materiales: "Materiales y baja rotación",
} as const;

export type WarehouseZone = {
  id: string;
  name: string;
  short: string;
  compact?: string;
  category: keyof typeof warehouseCategories;
  box: readonly [column: number, row: number, width: number, height: number];
  contents: readonly string[];
};

export type WarehouseZoneEdit = { id: string; name: string; products: string };
export const warehouseZoneRecordType = "mapa:zona";
export const warehouseZoneNameLimit = 90;
export const warehouseProductsLimit = 2400;

export const warehouseZones: readonly WarehouseZone[] = [
  { id: "recepcion", name: "Recepción de ejemplo", short: "Recepción", category: "operacion", box: [2, 2, 13, 8], contents: [] },
  { id: "estante-1", name: "Estante de ejemplo", short: "Estante", category: "estantes", box: [18, 4, 13, 15], contents: ["Referencia de prueba"] },
  { id: "kits", name: "Kits de ejemplo", short: "Kits", category: "kits", box: [35, 5, 13, 12], contents: ["Kit de prueba"] },
  { id: "empaque", name: "Empaque de ejemplo", short: "Empaque", category: "materiales", box: [6, 23, 19, 9], contents: ["Cajas de prueba"] },
];

export function warehousePlan(edits: readonly WarehouseZoneEdit[], zones = warehouseZones): WarehouseZone[] {
  const byId = new Map(edits.map((edit) => [edit.id, edit]));
  return zones.map((zone) => {
    const edit = byId.get(zone.id);
    if (!edit) return zone;
    const label = edit.name === zone.name ? {} : { short: edit.name, compact: undefined };
    return { ...zone, ...label, name: edit.name, contents: edit.products ? edit.products.split("\n") : [] };
  });
}
