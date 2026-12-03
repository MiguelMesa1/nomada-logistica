export const stockMovementReasons = {
  Ingreso: ["Pedido a proveedor", "Sobrante devuelto a bodega", "Traslado recibido", "Ajuste de inventario"],
  Egreso: ["Uso en empaque", "Insumo dañado", "Sobrante retirado (no se usó)", "Devolución a proveedor", "Traslado a otra área", "Ajuste de inventario"],
} as const;

export const otherStockReason = "otro";
export const stockReasonDetailLimit = 250;

export function resolveStockReason(movement: keyof typeof stockMovementReasons, selected: string, detail: string) {
  if (selected === otherStockReason) {
    const custom = detail.trim();
    return custom.length <= stockReasonDetailLimit ? custom : "";
  }
  return stockMovementReasons[movement].some((option) => option === selected) ? selected : "";
}
