import Link from "next/link";
import { Suspense } from "react";
import { DestinationEffectiveness } from "@/components/destination-effectiveness";
import { DestinationSearchInput } from "@/components/destination-search-input";
import { CarrierLogo } from "@/components/carrier-logo";
import { toggleDestinationCarrier } from "@/app/logistics-actions";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, CircleHelp, FileSpreadsheet, MapPin, Search, SlidersHorizontal, Truck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { defaultCoverageOrigin, destinationKey, isDestinationPaymentSheet, type DestinationCoverage } from "@/lib/destination-coverage";
import { number } from "@/lib/format";

function coverageUrl(filters: DestinationCoverage["filters"], page: number, results: boolean) {
  const query = new URLSearchParams({ modulo: "destinos" });
  for (const [key, value] of Object.entries(filters)) if (value || key === "origen") query.set(key, value);
  if (page > 1) query.set("pagina", String(page));
  return "/?" + query + (results ? "#resultados-destinos" : "");
}

function excelColumn(column: number) {
  let name = "";
  for (let value = column; value > 0; value = Math.floor((value - 1) / 26)) {
    name = String.fromCharCode(65 + (value - 1) % 26) + name;
  }
  return name;
}

const paymentLabels = [
  { payment: 1, key: "si", label: "Con recaudo", tone: "success", Icon: CheckCircle2 },
  { payment: -1, key: "no", label: "Sin recaudo", tone: "muted", Icon: XCircle },
  { payment: 0, key: "pendiente", label: "Recaudo no indicado", tone: "warning", Icon: CircleHelp },
] as const;

export function DestinationCoverageView({ coverage, settings, settingsOpen, today, syncAt }: {
  coverage: DestinationCoverage; settings?: string[]; settingsOpen?: boolean; today: string; syncAt?: string;
}) {
  const { catalogAvailable, sources, carriers, filters, catalogEntries, searched, total, page, pages, rows, carrierResults, destinationSearch, suggestions } = coverage;
  const pageLink = (selection: DestinationCoverage["filters"], pageNumber = 1, results = true) =>
    coverageUrl(selection, pageNumber, results);
  const rowsByCarrier = new Map<string, typeof rows>();
  for (const row of rows) {
    const group = rowsByCarrier.get(row.carrier);
    if (group) group.push(row);
    else rowsByCarrier.set(row.carrier, [row]);
  }
  const scopes = [
    { label: "Bogotá", origen: defaultCoverageOrigin, general: "", active: destinationKey(filters.origen) === "bogota" },
    { label: "Todos los orígenes", origen: "", general: "", active: !filters.origen && !filters.general },
    { label: "Matrices sin ciudad de origen", origen: "", general: "1", active: Boolean(filters.general) },
  ];
  const advanced = Boolean(filters.transportadora || filters.recaudo);
  return <>
    <Card className="coverage-panel">
      <CardHeader>
        <div className="coverage-title">
          <span className="coverage-emblem"><MapPin size={23} aria-hidden="true" /></span>
          <div><CardTitle>Consultar destinos</CardTitle><CardDescription>Consulta la cobertura y la efectividad de entrega por municipio.</CardDescription></div>
        </div>
        {catalogAvailable ? <span className="coverage-carrier-count"><Truck size={16} aria-hidden="true" />{carriers.length} transportadoras</span> : null}
      </CardHeader>
      <CardContent>
        <nav className="coverage-scopes" aria-label="Origen de la consulta">
          {scopes.map(({ label, origen, general, active }) => <Link key={label}
            href={pageLink({ ...filters, origen, general }, 1, false)} prefetch={false} aria-current={active ? "true" : undefined}>
            {label === "Bogotá" ? <MapPin size={15} aria-hidden="true" /> : null}{label}
          </Link>)}
        </nav>
        <form key={JSON.stringify(filters)} action="/" className="coverage-query">
          <input type="hidden" name="modulo" value="destinos" />
          <div className="coverage-main-search">
            {filters.general ? <><input type="hidden" name="general" value={filters.general} />
              <label>Origen<span className="coverage-search-field"><MapPin size={18} aria-hidden="true" /><span>Fichas sin origen específico</span></span></label></> :
              <label>Ciudad de origen<span className="coverage-search-field"><MapPin size={18} aria-hidden="true" />
                <input name="origen" type="search" maxLength={120} placeholder="Todos los orígenes" defaultValue={filters.origen} />
              </span></label>}
            <DestinationSearchInput initialValue={filters.buscar} initialDepartment={filters.departamento} />
            <Button type="submit">Consultar cobertura<ArrowRight size={17} aria-hidden="true" /></Button>
          </div>
          <details className="log-filter-panel coverage-advanced" open={advanced || undefined}>
            <summary><SlidersHorizontal size={16} aria-hidden="true" />Filtros de cobertura<ChevronDown size={16} aria-hidden="true" className="log-chevron" /></summary>
            <div className="admin-form coverage-filters">
              <label>Transportadora<select name="transportadora" defaultValue={filters.transportadora}>
                <option value="">Todas</option>{carriers.map((carrier) => <option key={carrier}>{carrier}</option>)}
              </select></label>
              <label>Contraentrega<select name="recaudo" defaultValue={filters.recaudo}>
                <option value="">Todas las modalidades</option>
                {paymentLabels.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              </select></label>
            </div>
          </details>
          {filters.fuente ? <input type="hidden" name="fuente" value={filters.fuente} /> : null}
          {searched ? <Link href="/?modulo=destinos" className="text-link coverage-reset">Limpiar filtros</Link> : null}
        </form>
        {!searched && carriers.length ? <nav className="coverage-carrier-links" aria-label="Filtrar por transportadora">
          {carriers.map((carrier) => {
            const active = filters.transportadora === carrier;
            return <Link key={carrier} prefetch={false} aria-current={active ? "true" : undefined}
              href={pageLink({ ...filters, transportadora: active ? "" : carrier, fuente: "" }, 1, false)}>
              <CarrierLogo carrier={carrier} />{carrier}
            </Link>;
          })}
        </nav> : catalogAvailable && !carriers.length ? <p className="coverage-source-note muted">No hay transportadoras habilitadas.</p> : null}
        {!catalogAvailable ? <p className="coverage-source-note muted" role="status">El catálogo de cobertura aún no está disponible. Puedes buscar un municipio para consultar las entregas de Effi.</p> : null}
        {filters.fuente ? <p className="coverage-source-note muted">Pestaña: {filters.fuente} · <Link className="text-link" href={pageLink({ ...filters, fuente: "" }, 1)}>Consultar todas las pestañas</Link></p> : null}
      </CardContent>
    </Card>
    {searched ? <Card id="resultados-destinos" className="coverage-results" tabIndex={-1}>
      <CardHeader>
        <div><CardTitle>{catalogAvailable ? "Resultados de cobertura" : "Resultados de entrega"}</CardTitle>
          <CardDescription>{[filters.buscar, filters.departamento && destinationKey(filters.departamento) !== destinationKey(filters.buscar) ? filters.departamento : "",
            filters.general ? "Matrices sin ciudad de origen" : filters.origen && "Desde " + filters.origen, filters.fuente || filters.transportadora].filter(Boolean).join(" · ") || "Todos los orígenes"}</CardDescription></div>
        {catalogAvailable ? <span className="tag">{number(total)} {total === 1 ? "registro" : "registros"}</span> : null}
      </CardHeader>
      {suggestions.length ? <CardContent>
        <nav className="coverage-scopes" aria-label="Municipios con nombres parecidos">
          <strong>¿Buscabas alguno de estos municipios?</strong>
          {suggestions.map(({ name, department }) => <Link key={name} href={pageLink({ ...filters, buscar: name })} prefetch={false}>
            {name}{department ? " · " + department : ""}
          </Link>)}
        </nav>
      </CardContent> : null}
      {destinationKey(destinationSearch) ? <CardContent>
        <Suspense key={destinationSearch} fallback={<p className="muted" role="status">Consultando efectividad de entrega en Effi…</p>}>
          <DestinationEffectiveness search={destinationSearch} today={today} syncAt={syncAt} />
        </Suspense>
      </CardContent> : null}
      {carrierResults.length ? <CardContent className="coverage-carrier-results">
        {filters.recaudo || filters.transportadora ? <Link className="text-link" href={pageLink({ ...filters, recaudo: "", transportadora: "", fuente: "" })} prefetch={false}>
          Ver todas las modalidades y transportadoras
        </Link> : null}
        {carrierResults.map(({ carrier, payments }) => {
          const carrierRows = rowsByCarrier.get(carrier) ?? [];
          return <section className="coverage-carrier-result" aria-label={"Cobertura de " + carrier} key={carrier}>
            <h3><CarrierLogo carrier={carrier} />{carrier}</h3>
            <div className="coverage-modalities">
              {paymentLabels.map(({ payment, key, label, tone, Icon }) => {
                const result = payments.find((item) => item.payment === payment);
                if (!result) return null;
                const active = filters.recaudo === key && filters.transportadora === carrier;
                return <Link key={key} className="coverage-modality" prefetch={false} aria-current={active ? "true" : undefined}
                  href={pageLink({ ...filters, transportadora: carrier, recaudo: active ? "" : key })}>
                  <span className={`log-badge log-badge-${tone}`}><Icon size={15} aria-hidden="true" />{label}</span>
                  <small>{number(result.entries)} {result.entries === 1 ? "registro" : "registros"}{result.withoutOrigin ? " · " + number(result.withoutOrigin) + " sin origen específico" : ""}</small>
                </Link>;
              })}
            </div>
            {carrierRows.length ? <details className="log-filter-panel coverage-carrier-details" open={carrier === "Inter Rapidísimo" && Boolean(filters.buscar) || undefined} key={JSON.stringify(filters)}>
              <summary>Ver fichas en esta página <span className="tag">{carrierRows.length}</span><ChevronDown size={16} aria-hidden="true" className="log-chevron" /></summary>
              <div className="coverage-records">{carrierRows.map((row) => {
          const { Icon, tone, label } = paymentLabels.find(({ payment }) => payment === row.payment) ?? paymentLabels[2];
          const trip = row.carrier === "Inter Rapidísimo" ? row.fields.TRAYECTO : "";
          const difficult = destinationKey(trip ?? "").includes("dificil acceso");
          return <details className="record coverage-record" key={row.id}>
            <summary>
              <span className="coverage-place"><strong>{row.destination || "Destino no indicado"}</strong>{row.department ? <small>{row.department}</small> : null}</span>
              <span className="coverage-route-origin">{row.origin ? "Origen " + row.origin : isDestinationPaymentSheet(row.source) ? "Ficha por destino · sin origen específico" : row.fields["Regional en la matriz"] ? "Regional " + row.fields["Regional en la matriz"] : "Origen no informado"}</span>
              <span className="coverage-route-badges">
                <span className={`log-badge log-badge-${tone}`}><Icon size={14} aria-hidden="true" />{label}</span>
                {trip ? <span className={`log-badge log-badge-${difficult ? "warning" : "muted"}`} title="Trayecto">
                  {difficult ? "Difícil acceso" : trip}</span> : null}
              </span>
              <ChevronDown size={16} aria-hidden="true" className="log-chevron" />
            </summary>
            <div className="record-body">
              <dl className="guide-meta">
                {row.originDepartment ? <div><dt>Departamento de origen</dt><dd>{row.originDepartment}</dd></div> : null}
                {Object.entries(row.fields).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
              </dl>
              <p className="muted">Excel · {row.source} · {row.sourceColumn ? "Celda " + excelColumn(row.sourceColumn) + row.sourceRow : "Fila " + number(row.sourceRow)}</p>
            </div>
          </details>;
              })}</div>
            </details> : filters.transportadora !== carrier ? <Link className="text-link" href={pageLink({ ...filters, transportadora: carrier })} prefetch={false}>Ver resultados de {carrier}</Link> : null}
          </section>;
        })}
      </CardContent> : null}
      {catalogAvailable && !total ? <div className="log-empty"><Search size={22} aria-hidden="true" /><p>No hay registros con esa combinación.</p>
        {filters.origen ? <Link className="text-link" href={pageLink({ ...filters, origen: "" })}>Consultar todos los orígenes</Link> : null}
      </div> : null}
      {pages > 1 ? <CardContent className="log-links coverage-pagination">
        {page > 1 ? <Link className="button button-outline" href={pageLink(filters, page - 1)}><ArrowLeft size={15} aria-hidden="true" />Anterior</Link> : null}
        <span>Página {number(page)} de {number(pages)}</span>
        {page < pages ? <Link className="button button-outline" href={pageLink(filters, page + 1)}>Siguiente<ArrowRight size={15} aria-hidden="true" /></Link> : null}
      </CardContent> : null}
    </Card> : null}
    {settings?.length ? <details className="log-filter-panel carrier-settings" open={settingsOpen || undefined}>
      <summary><SlidersHorizontal size={16} aria-hidden="true" />Configurar transportadoras<ChevronDown size={15} aria-hidden="true" className="log-chevron" /></summary>
      <ul>{settings.map((carrier) => {
        const enabled = carriers.includes(carrier);
        return <li key={carrier}>
          <span><CarrierLogo carrier={carrier} /><strong>{carrier}</strong></span>
          <span className={enabled ? "tag success" : "tag"}>{enabled ? "Habilitada" : "Deshabilitada"}</span>
          <form action={toggleDestinationCarrier}>
            <input type="hidden" name="carrier" value={carrier} />
            <Button type="submit" variant="outline" name="enabled" value={enabled ? "no" : "yes"}
              aria-label={(enabled ? "Deshabilitar " : "Habilitar ") + carrier}>{enabled ? "Deshabilitar" : "Habilitar"}</Button>
          </form>
        </li>;
      })}</ul>
    </details> : null}
    {sources.length ? <details className="log-filter-panel coverage-sources">
      <summary><FileSpreadsheet size={16} aria-hidden="true" />Ver las {sources.length} pestañas de origen <span className="tag">{number(catalogEntries)} registros</span><ChevronDown size={15} aria-hidden="true" className="log-chevron" /></summary>
      <p className="coverage-source-note muted">Matrices de cobertura Colombia · 06.11.2024. Confirma la vigencia con la transportadora antes de ofrecer el servicio.</p>
      <ul>
        {sources.map((source) => <li key={source.name}>
          <Link className="text-link" href={pageLink({ buscar: "", origen: "", general: "", transportadora: source.carrier, fuente: source.name, recaudo: "", departamento: "" })} prefetch={false}>{source.name}</Link>
          <small>{number(source.entries)} registros</small>
        </li>)}
      </ul>
    </details> : null}
  </>;
}
