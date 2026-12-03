import { carrierComparison } from "@/lib/carrier-metrics";
import { destinationKey } from "@/lib/destination-coverage";
import { syncedDeliveryGuides } from "@/lib/logistics-store";
import { bogotaDate, number } from "@/lib/format";
import { demo } from "@/lib/store";
import { CarrierLogo } from "./carrier-logo";

const percent = new Intl.NumberFormat("es-CO", { style: "percent", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export async function DestinationEffectiveness({ search, today, syncAt }: { search: string; today: string; syncAt?: string }) {
  const to = syncAt ? bogotaDate(new Date(syncAt)) : today;
  const from = "0001-01-01";
  const guides = await syncedDeliveryGuides(search, from, to).catch(() => null);
  if (!guides) return <p className="muted" role="status">No pudimos consultar el historial sincronizado de Effi.</p>;
  const primary = ["Coordinadora", "Inter Rapidísimo"];
  const rows = carrierComparison(guides.map((guide) => ({ ...guide, city: search,
    carrier: primary.find((name) => destinationKey(name) === destinationKey(guide.carrier)) ?? guide.carrier })), search, from, to, to);
  const sent = rows.reduce((total, row) => total + row.sent, 0);
  const delivered = rows.reduce((total, row) => total + row.delivered, 0);
  const first = guides.reduce((date, guide) => guide.shipped < date ? guide.shipped : date, to);
  return <section className="destination-effectiveness" aria-labelledby="destination-effectiveness-title">
    <header><div><h3 id="destination-effectiveness-title">Efectividad de entrega en {search}</h3>
      <p className="muted">{demo ? "Demostración" : "Todo el historial sincronizado de Effi"} · {sent ? `Envíos registrados del ${first} al ${to}` : `Corte ${to}`} · Todos los orígenes</p></div>
      {sent ? <strong>{percent.format(delivered / sent)}</strong> : null}</header>
    {sent ? <><p>{number(delivered)} entregadas de {number(sent)} guías enviadas</p>
      <ul>{[...primary, ...rows.map(({ carrier }) => carrier).filter((name) => !primary.includes(name))].map((carrier, index) => {
        const row = rows.find((entry) => entry.carrier === carrier);
        return <li key={carrier} data-carrier-tone={index < 2 ? index : undefined}>
          <span><CarrierLogo carrier={carrier} />{carrier}</span>
          {row ? <><strong>{percent.format(row.delivered / row.sent)}</strong>
            <small>{number(row.delivered)} de {number(row.sent)} entregadas{row.average === null ? "" : " · " + decimal.format(row.average) + " días promedio"}</small></>
            : <small>Sin guías sincronizadas para este destino</small>}
        </li>;
      })}</ul></>
      : <p className="muted">Sin envíos registrados para este municipio en el período. Escribe el nombre completo que aparece en Effi.</p>}
  </section>;
}
