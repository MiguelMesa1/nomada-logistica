type RecordField = {
  name: string;
  label: string;
  maxLength: number;
  type?: "date" | "tel";
  placeholder?: string;
  linked?: boolean;
};

const customer: RecordField = { name: "customer", label: "Nombre del cliente", maxLength: 120 };
const phone: RecordField = { name: "phone", label: "Teléfono", maxLength: 60, type: "tel" };

export const workRecordFields: Partial<Record<string, readonly RecordField[]>> = {
  pqrs: [customer, phone, { name: "effiNovelty", label: "Novedad Effi", maxLength: 180, linked: true }],
  oficina: [
    customer,
    phone,
    { name: "secondPhone", label: "Celular 2", maxLength: 60, type: "tel" },
    { name: "shipped", label: "Fecha de envío", maxLength: 10, type: "date" },
    { name: "shipmentStatus", label: "Estado del envío", maxLength: 100, placeholder: "En oficina" },
  ],
  cambios: [
    customer,
    phone,
    { name: "received", label: "Fecha del cambio", maxLength: 10, type: "date" },
    { name: "replacement", label: "Producto que salió", maxLength: 130, placeholder: "Guardabarros delantero NS carburada" },
    { name: "freight", label: "Quién paga el flete", maxLength: 80, placeholder: "Paga empresa" },
    { name: "freightCost", label: "Costo del flete", maxLength: 80, placeholder: "$16.400" },
    { name: "extraPurchase", label: "Compra adicional", maxLength: 130, placeholder: "Guardabarros trasero / $41.000" },
    { name: "balance", label: "Valor del excedente", maxLength: 80, placeholder: "$32.000 en efectivo" },
    { name: "comments", label: "Observaciones finales", maxLength: 200 },
  ],
};
