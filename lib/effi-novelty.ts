import { addDays, validDate } from "./format.ts";

type Row = Record<string, unknown>;
export const noveltyId = (value: string) => /^[1-9]\d{0,12}$/.test(value);
const text = (r: Row, key: string, limit = 160) =>
  typeof r[key] === "string" || typeof r[key] === "number" ? String(r[key]).trim().slice(0, limit) : "";

export const effiNoveltyStates: Record<string, string> = {
  "1": "Pendiente de solución", "2": "Pendiente de aprobación", "3": "Solucionada",
  "4": "Cerrada por estado final de guía", "5": "Cerrada por nueva novedad", "6": "Cerrada por nuevo estado sin novedad",
};

export const effiSolutionStates: Record<string, string> = {
  "1": "Pendiente de revisión", "2": "Aprobada", "3": "Rechazada", "4": "Pendiente de envío a la transportadora",
};

function photoLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function party(row: Row, side: "remitente" | "destinatario") {
  return {
    name: text(row, "nombre_" + side), address: text(row, "direccion_" + side, 250), phones: text(row, "telefonos_" + side),
    city: text(row, "nombre_ciudad_" + side), region: text(row, "nombre_provincia_" + side), country: text(row, "nombre_pais_" + side),
  };
}

export function normalizeEffiNovelty(row: Row) {
  const state = text(row, "est_novedad");
  return {
    id: text(row, "id"), company: text(row, "empresa"), key: (text(row, "sucursal_guia") || text(row, "sucursal")) + ":" + text(row, "id"),
    number: text(row, "guia_novedad"), reason: text(row, "nombre_novedad"), at: text(row, "fecha_trans_transportadora"),
    state, stateLabel: text(row, "estado_novedad") || effiNoveltyStates[state] || "",
    type: text(row, "t_novedad"), typeLabel: text(row, "tipo_novedad"), active: text(row, "vigente") === "1",
    initial: text(row, "guia_inicial_adicional") === "1",
    carrierId: text(row, "transportadora_efficommerce"), carrier: text(row, "nombre_transportadora_efficommerce"),
    reasonId: text(row, "id_novedad"), clarification: text(row, "aclaracion", 2000), managementCount: text(row, "cant_gestion"),
    recorded: text(row, "fecha_trans"), lastManagement: text(row, "fecha_ultima_gestion"), solved: text(row, "fecha_solucion"),
    responsible: text(row, "nombre_responsable"), photo: photoLink(text(row, "url_foto", 2000)),
    guide: {
      id: text(row, "id_transaccion_guia") || text(row, "id_guia"), initial: text(row, "guia"), returned: text(row, "guia_adicional"),
      created: text(row, "fecha_trans_guia"), processing: text(row, "fecha_estado_proceso"), state: text(row, "estado"),
      branch: text(row, "nombre_sucursal"), costCenter: text(row, "nombre_centro_costos"), saleLocation: text(row, "nombre_ubicacion_venta"),
      carrier: text(row, "nombre_transportadora"), service: text(row, "servicio"), payment: text(row, "forma_pago"),
      freight: text(row, "valor_flete"), declared: text(row, "valor_declarado"),
      cod: text(row, "recaudo") === "1" ? text(row, "valor_recaudo") : "", content: text(row, "contenido", 800),
      active: text(row, "vigente_guia"),
    },
    sender: party(row, "remitente"), recipient: party(row, "destinatario"),
  };
}

export type EffiNovelty = ReturnType<typeof normalizeEffiNovelty>;
export type EffiSolution = { id: string; name: string; delivery: boolean };

export const canSolveEffiNovelty = (item: EffiNovelty) =>
  item.active && item.initial && item.type === "2" && item.state === "1" && item.guide.active === "1" &&
  noveltyId(item.id) && noveltyId(item.company) && noveltyId(item.carrierId) && noveltyId(item.reasonId) &&
  /^\d{1,13}$/.test(item.managementCount);

export function effiSolutionCatalog(item: Pick<EffiNovelty, "carrierId" | "reasonId">): EffiSolution[] | null {
  // Verified against Effi's Create solution form for Coordinadora, reason 713.
  if (item.carrierId !== "6" || item.reasonId !== "713") return null;
  return [
    { id: "8", name: "Devolver a remitente inicial", delivery: false },
    { id: "12", name: "Entregar en punto droop o en droop terminal", delivery: true },
    { id: "15", name: "Entregar en nueva dirección", delivery: true },
    { id: "25", name: "Volver a ofrecer", delivery: true },
  ];
}

export function confirmedEffiSolutions(rows: Row[], item: EffiNovelty): EffiSolution[] {
  const found = new Map<string, EffiSolution>();
  const inconsistent = new Set<string>();
  for (const row of rows) {
    if (text(row, "empresa") !== item.company || text(row, "transportadora_efficommerce") !== item.carrierId ||
      text(row, "id_novedad") !== item.reasonId || !["2", "4"].includes(text(row, "est_gestion"))) continue;
    const id = text(row, "id_solucion"), name = text(row, "nombre_solucion");
    if (!noveltyId(id) || !name) continue;
    const delivery = validDate(text(row, "fecha_nueva_entrega")) && ["destinatario_gestion", "direccion_gestion", "telefonos_gestion"].every((key) => text(row, key));
    if (!delivery && !/^devolver .*remitente/i.test(name)) continue;
    const previous = found.get(id);
    if (previous && (previous.name !== name || previous.delivery !== Boolean(delivery))) inconsistent.add(id);
    found.set(id, { id, name, delivery: Boolean(delivery) });
  }
  return [...found.values()].filter(({ id }) => !inconsistent.has(id)).sort((a,b) => a.name.localeCompare(b.name, "es"));
}

export function effiSolutionPayload(item: EffiNovelty, options: EffiSolution[], form: FormData, today: string) {
  if (!canSolveEffiNovelty(item)) return null;
  const field = (key: string) => { const v = form.get(key); return typeof v === "string" ? v.trim() : ""; };
  const option = options.find(({ id }) => id === field("solution"));
  const gestion = field("description");
  if (!option || !gestion || gestion.length > 1024) return null;
  const base = { id_novedad: Number(item.id), empresa_novedad: Number(item.company), gestion, id_solucion: Number(option.id) };
  if (!option.delivery) return base;
  const date = field("date"), name = field("recipient"), address = field("address"), phone = field("phones");
  if (!validDate(date) || date < addDays(today, 1) || date > addDays(today, 5) ||
    !name || name.length > 50 || !address || address.length > 100 || phone.length < 7 || phone.length > 40) return null;
  return { ...base, fecha_nueva_entrega: date, destinatario: name, direccion: address, telefonos: phone };
}

export async function readEffiSolutionReceipt(response: Response, item: Pick<EffiNovelty, "company" | "id">, option: number) {
  const result = await response.json();
  if ([400, 401, 403, 404, 422].includes(response.status) && result?.ok === false) return { rejected: true } as const;
  const row = result?.data as Row | undefined;
  if (response.status !== 201 || result?.ok !== true || !row || text(row, "empresa_novedad") !== item.company ||
    text(row, "id_novedad") !== item.id || text(row, "id_solucion") !== String(option) || !noveltyId(text(row, "id"))) {
    throw new Error("Effi no confirmó el registro de la solución");
  }
  return { rejected: false, id: text(row, "id"), state: text(row, "est_gestion"), noveltyState: text(row, "est_novedad") } as const;
}

export function normalizeEffiSolution(row: Row) {
  const state = text(row, "est_gestion");
  return {
    id: text(row, "id_gestion"), name: text(row, "nombre_solucion"), description: text(row, "gestion", 1024),
    state: text(row, "estado_gestion") || effiSolutionStates[state] || "", at: text(row, "fecha_trans_gestion"),
    approvedAt: text(row, "fecha_aprobar_gestion"), rejectedAt: text(row, "fecha_rechazar_gestion"),
    reason: text(row, "comentario_rechazar", 1024), deliveryDate: text(row, "fecha_nueva_entrega"),
    nameOfRecipient: text(row, "destinatario_gestion"), address: text(row, "direccion_gestion"), phones: text(row, "telefonos_gestion"),
    responsible: text(row, "nombre_responsable_crear"), reviewer: text(row, "nombre_responsable_aprobar") || text(row, "nombre_responsable_rechazar"),
  };
}
