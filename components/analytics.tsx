import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, CircleDollarSign, Hash, MapPin, Package, ShoppingBag } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Trend } from "@/components/trend";
import { money, number, percent, type Metric, type Summary } from "@/lib/sales";

export function periodLabel(value: string) {
  return new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(value));
}

function Delta({ value, prior }: { value: number; prior: number }) {
  if (!prior) return <span className="muted">Periodo previo sin base</span>;
  const change = (value - prior) / prior;
  const Icon = change < 0 ? ArrowDownRight : ArrowUpRight;
  return <span className={change < 0 ? "delta negative" : "delta"}><Icon size={14} />{change >= 0 ? "+" : ""}{percent(change)} <span>vs. periodo anterior</span></span>;
}

export function Overview({ summary, postsHref, locationsHref }: { summary: Summary; postsHref: string; locationsHref: string }) {
  const { totals, previous, posts, cities } = summary;
  const leader = posts.find((item) => item.orders && item.id);
  const city = cities[0];
  const metrics = [
    { label: "Pedidos registrados", value: number(totals.registered), icon: Package, current: totals.registered, prior: previous.registered },
    { label: "Ventas válidas", value: number(totals.orders), icon: ShoppingBag, current: totals.orders, prior: previous.orders },
    { label: "Ticket promedio", value: money(totals.ticket), icon: CircleDollarSign, current: totals.ticket, prior: previous.ticket },
  ];
  return <>
    <div className="metric-grid">
      <section className="hero-metric">
        <div className="metric-label"><span>VALOR COMERCIAL</span><Banknote size={21} /></div>
        <strong>{money(totals.revenue)}</strong>
        <div><span className="currency">COP</span><Delta value={totals.revenue} prior={previous.revenue} /></div>
      </section>
      {metrics.map(({ label, value, icon: Icon, current, prior }) => <section className="card metric" key={label}>
        <div className="metric-label"><span>{label}</span><Icon size={17} /></div>
        <strong>{value}</strong><Delta value={current} prior={prior} />
      </section>)}
    </div>
    <div className="overview-grid">
      <Card>
        <CardHeader><div><CardTitle>Evolución de ventas</CardTitle><CardDescription>Valor comercial en pesos colombianos</CardDescription></div>
          <span className="chart-legend"><i />Ventas</span></CardHeader>
        <CardContent><Trend data={summary.trend} /></CardContent>
      </Card>
      <Card>
        <CardHeader><div><CardTitle>Ranking por Post ID</CardTitle><CardDescription>Principales publicaciones por pedidos</CardDescription></div>
          <Link className="text-link" href={postsHref}>Ver ranking <ArrowRight size={14} /></Link></CardHeader>
        <CardContent><Ranking rows={posts.filter((row) => row.orders).slice(0, 5)} /></CardContent>
      </Card>
    </div>
    <div className="overview-grid">
      <Card className="compact-card"><CardHeader><span className="tile-icon"><Hash size={19} /></span><div>
        <CardDescription>Post ID líder</CardDescription><CardTitle>{leader?.name ?? "Sin ventas atribuidas"}</CardTitle>
        {leader ? <p className="muted">{leader.id} · {number(leader.orders)} pedidos</p> : null}
      </div></CardHeader></Card>
      <Card className="compact-card"><CardHeader><span className="tile-icon"><MapPin size={19} /></span><div>
        <CardDescription>Ciudad líder</CardDescription><CardTitle>{city?.id ?? "Sin destinos"}</CardTitle>
        {city ? <Link className="text-link" href={locationsHref}>{number(city.orders)} pedidos <ArrowRight size={14} /></Link> : null}
      </div></CardHeader></Card>
    </div>
  </>;
}

type PostRow = Summary["posts"][number];
function Ranking({ rows }: { rows: PostRow[] }) {
  if (!rows.length) return <p className="empty">Sin ventas válidas en este periodo.</p>;
  const max = Math.max(...rows.map((row) => row.orders));
  return <ol className="rank-list">
    {rows.map((row, index) => <li key={row.id}>
      <span className={index === 0 ? "rank first" : "rank"}>{index + 1}</span>
      <div className="rank-name"><strong>{row.name}</strong><small>{row.id || "Sin atribución"}</small>
        <div className="meter" aria-hidden="true"><i style={{ width: percent(row.orders / max).replace(",", ".").replace(/\s/g, "") }} /></div>
      </div>
      <div className="rank-value"><strong>{number(row.orders)}</strong><small>{money(row.revenue)}</small></div>
    </li>)}
  </ol>;
}

export function MetricsTable({ rows, label, sortHref, detailHref }: {
  rows: (Metric & Partial<PostRow>)[]; label: string;
  sortHref: (key: string) => string; detailHref?: (id: string) => string;
}) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table>
      <thead><tr><th>{label}</th>{detailHref ? <th>Campaña</th> : null}
        <th><Link href={sortHref("orders")}>Pedidos ↕</Link></th>
        <th><Link href={sortHref("revenue")}>Valor comercial ↕</Link></th>
        <th><Link href={sortHref("ticket")}>Ticket ↕</Link></th><th>Participación</th>{detailHref ? <th>Tendencia</th> : null}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <td>{detailHref ? <Link className="row-link" href={detailHref(row.id || "~")}>
          <strong>{row.name}</strong><small className="mono">{row.id || "Sin atribución"}{row.active === false ? " · Inactivo" : ""}</small>
        </Link> : <strong>{row.id}</strong>}</td>
        {detailHref ? <td>{row.campaign || "—"}</td> : null}
        <td>{number(row.orders)}</td><td>{money(row.revenue)}</td><td>{money(row.ticket)}</td><td>{percent(row.share)}</td>
        {detailHref ? <td>{row.previous ? percent((row.orders - row.previous) / row.previous) : "—"}</td> : null}
      </tr>)}</tbody>
    </table>
    {rows.length ? null : <p className="empty">No hay resultados para los filtros seleccionados.</p>}
  </div>;
}
