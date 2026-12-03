import { addDays, bogotaDate, type Creative, type Issue, type Order, type Profile, type Run } from "./sales";

export const demoProfile: Profile = { id: "demo", name: "Diana Ruiz", role: "principal", active: true, export: true, sync: false, catalog: false };
export const demoCatalog: Creative[] = [
  { id: "120210001", name: "Kit de arrastre premium", campaign: "Repuestos", product: "Kit de arrastre", active: true },
  { id: "120210002", name: "Frenado seguro", campaign: "Repuestos", product: "Pastillas", active: true },
  { id: "120210003", name: "Equípate para la ruta", campaign: "Ruta Nómada", product: "Casco", active: true },
  { id: "120210004", name: "Combo mantenimiento", campaign: "Repuestos", product: "Aceite", active: true },
  { id: "120210005", name: "La ciudad en dos ruedas", campaign: "Ruta Nómada", product: "Accesorios", active: true },
  { id: "120210006", name: "Luces para la noche", campaign: "Ruta Nómada", product: "Iluminación", active: false },
];
const locations = [
  ["Bogotá", "Bogotá D.C."], ["Medellín", "Antioquia"], ["Cali", "Valle del Cauca"], ["Barranquilla", "Atlántico"],
  ["Bucaramanga", "Santander"], ["Pereira", "Risaralda"], ["Cartagena", "Bolívar"],
];
const statuses = ["entregado", "pagado", "confirmado", "pendiente", "cancelado", "devuelto"];

export function demoData(today = bogotaDate()) {
  let seed = 84;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const orders: Order[] = [];
  const issues: Issue[] = [];
  for (let day = 0; day < 90; day++) {
    const date = addDays(today, day - 89);
    const count = Math.round(39 + day * 0.43 + Math.sin(day * 0.63) * 12 + random() * 15);
    for (let index = 0; index < count; index++) {
      const id = "NM-" + (10000 + orders.length);
      const postIndex = [0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4][Math.floor(random() * 12)];
      const post = index === 0 && day % 4 === 0 ? "" : index === 1 && day % 9 === 0 ? "120219999" : demoCatalog[postIndex].id;
      const [city, region] = locations[Math.floor(random() ** 1.8 * locations.length)];
      const status = statuses[random() < 0.85 ? Math.floor(random() * 3) : 3 + Math.floor(random() * 3)];
      orders.push({ id, date, post, city, originalCity: city, region, status, amount: 37000 + Math.round(random() * 190) * 1000, updated: "" });
      if (post === "" || post === "120219999") issues.push({ reference: id, kind: post ? "Post ID sin catálogo" : "Sin atribución", detail: post || "Post ID vacío" });
    }
  }
  const runs: Run[] = [{ id: "demo", at: today + "T10:42:00-05:00", status: "exitosa", received: orders.length, accepted: orders.length, errors: issues.length, duration: 935 }];
  return { orders, catalog: demoCatalog, issues: issues.reverse(), runs };
}
