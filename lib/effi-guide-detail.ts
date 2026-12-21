import { textValue } from "./effi-return-indicator.ts";

type Row = Record<string, unknown>;

export function guidePackageFromEffi(row: Row) {
  const read = (key: string) => textValue(row[key]).trim();
  const branch = read("sucursal_ref"), id = read("id_ref"), prefix = read("prefijo_ref");
  const remission = read("t_trans_ref") === "4" && /^\d{1,13}$/.test(branch) && /^\d{1,13}$/.test(id)
    ? { branch, id, prefix, number: [prefix, id].filter(Boolean).join("-") } : null;
  return { recipient: read("nombre_destinatario"), content: read("contenido"), remission };
}

export type GuidePackageInfo = ReturnType<typeof guidePackageFromEffi>;

export function selectEffiRemissionPackage(rows: Row[], total: number, company: string, reference: NonNullable<GuidePackageInfo["remission"]>) {
  const row = rows[0];
  const read = (key: string) => textValue(row?.[key]).trim();
  // This endpoint is scoped to the API key's company; its response may omit empresa.
  if (total !== 1 || rows.length !== 1 || !row || (read("empresa") && read("empresa") !== company) ||
    read("sucursal") !== reference.branch || read("id") !== reference.id ||
    (reference.prefix && read("prefijo") !== reference.prefix) || !Array.isArray(row.lista_detalles)) return null;
  const items = row.lista_detalles.flatMap((item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const detail = item as Row;
    const description = textValue(detail.descripcion).trim();
    const sku = textValue(detail.referencia).trim();
    const quantity = textValue(detail.cantidad).trim();
    return description || sku ? [{ description, reference: sku, quantity: /^\d+(?:\.\d+)?$/.test(quantity) ? quantity : "" }] : [];
  });
  return { number: read("id_transaccion") || reference.number, customer: read("nombre_cliente"), items };
}

export function effiRecipient(row: Row) {
  const name = textValue(row.nombre_destinatario).trim();
  const entries = Array.isArray(row.telefonos_destinatario) ? row.telefonos_destinatario : [row.telefonos_destinatario];
  const phones = new Map<string, string>();
  for (const entry of entries) for (const piece of textValue(entry).split(/[,;|/\r\n]+|\s+-\s+/)) {
    const mobileNumbers = piece.match(/(?<!\d)(?:\+?57[ .-]?)?3\d{2}[ .-]?\d{3}[ .-]?\d{4}(?!\d)/g);
    for (const phone of mobileNumbers && mobileNumbers.length > 1 ? mobileNumbers : [piece.trim()]) {
      const digits = phone.replace(/\D/g, "");
      if (/^[+(\d][\d(). +\-]*$/.test(phone) && /^\d{7,13}$/.test(digits)) phones.set(digits, phone);
    }
  }
  const [phone = "", secondPhone = ""] = phones.values();
  return { name, phone, secondPhone };
}

export function selectEffiGuide(rows: Row[], total: number, company: string, number: string) {
  if (!total && !rows.length) return null;
  const row = rows[0];
  if (total !== 1 || rows.length !== 1 || !row ||
    textValue(row.empresa).trim() !== company || textValue(row.guia).trim() !== number) {
    throw new Error("Effi no devolvió una guía inequívoca");
  }
  return row;
}

const quantity = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

export function formatEffiGuideDetail(guide: string, row: Row) {
  const read = (key: string) => textValue(row[key]).replace(/\s+/g, " ").trim();
  const date = (key: string, time = false) =>
    /^(?!0000)\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2})?/.exec(read(key))?.[0].slice(0, time ? 16 : 10).replace("T", " ") ?? "";
  const currency = /^[A-Z]{3}$/.test(read("divisa")) ? read("divisa") : "";
  const numeric = (key: string) => {
    const value = read(key);
    return /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? quantity.format(Number(value)) : "";
  };
  const label = (name: string, value: string) => value ? name + " · " + value : "";
  const join = (parts: string[], separator = " · ") => parts.filter(Boolean).join(separator);
  const money = (key: string) => {
    const value = numeric(key);
    return value ? join([value, currency], " ") : "";
  };
  const section = (title: string, parts: string[]) => parts.some(Boolean) ? join([title, ...parts], "\n") : "";
  const carrier = read("nombre_transportadora_efficommerce") || read("nombre_transportadora");
  const active = read("vigente");
  const collect = read("recaudo");
  const packages = numeric("cant_paquetes");
  const weight = numeric("peso_total");
  const origin = read("nombre_ciudad_remitente");
  const destination = join([read("nombre_ciudad_destinatario"), read("nombre_provincia_destinatario")], ", ");
  return join([
    join([
      join(["Guía " + guide, carrier]),
      label("Estado en Effi", read("estado_efficommerce")),
      label("Estado de la transportadora", read("estado")),
      join([active === "1" ? "Vigente" : active === "0" ? "Anulada" : "",
        read("liquidacion_efficommerce") === "1" && read("devolucion_efficommerce") === "1" ? "Liquidada como devolución" : ""]),
    ], "\n"),
    section("Fechas", [
      label("Creación", date("fecha_trans", true)),
      label("Envío", date("fecha_envio")),
      label("Entrega esperada", date("fecha_entrega_esperada")),
      label("Estado final", date("fecha_estado_final")),
    ]),
    section("Envío", [
      join([origin, destination], " → "),
      join([read("servicio"), packages ? packages + (packages === "1" ? " paquete" : " paquetes") : "",
        weight ? weight + " kg" : ""]),
      join([collect === "1" ? "Con recaudo" : collect === "0" ? "Sin recaudo" : "", label("Pago del flete", read("forma_pago"))]),
    ]),
    section("Valores", [
      label("Valor declarado", money("valor_declarado")),
      collect === "1" ? label("Recaudo contraentrega", money("valor_recaudo")) : "",
      join([label("Flete", money("valor_flete")), label("Descuento", money("descuento"))]),
      join([label("Flete calculado", money("costo_flete_api_calculado")),
        label("Manejo calculado", money("costo_manejo_api_calculado")), label("Otros costos calculados", money("costo_otros_api_calculado"))]),
    ]),
    section("Referencias", [
      label("Documento", join([read("tipo_trans_ref"), read("prefijo_ref"), read("id_ref")], " ")),
      label("Relación de despacho", join([read("prefijo_relacion_despacho"), read("id_relacion_despacho")], "-")),
      join([label("Centro de costos", read("nombre_centro_costos")), label("Sucursal", read("nombre_sucursal"))]),
    ]),
    "Fuente · Effi en tiempo real",
  ], "\n\n");
}
