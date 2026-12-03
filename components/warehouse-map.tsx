"use client";

import { useState } from "react";
import { MapPin, Minus, Pencil, Plus, Search } from "lucide-react";
import { updateWarehouseZone } from "@/app/logistics-actions";
import { warehouseCategories, warehouseProductsLimit, warehouseZoneNameLimit, type WarehouseZone } from "@/lib/warehouse-plan";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const searchKey = (text: string) => text.toLocaleLowerCase("es-CO").normalize("NFD").replace(/\p{M}/gu, "").trim();

export function WarehouseMap({ zones, editable, initialZone }: { zones: readonly WarehouseZone[]; editable: boolean; initialZone: string }) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(initialZone);
  const [zoomed, setZoomed] = useState(false);
  const tokens = searchKey(search).split(/\s+/).filter(Boolean);
  const matches = zones.filter((zone) => {
    const keywords = searchKey([zone.name, warehouseCategories[zone.category], ...zone.contents].join(" "));
    return tokens.every((token) => keywords.includes(token));
  });
  const matchIds = new Set(matches.map(({ id }) => id));
  const selected = matches.find(({ id }) => id === selectedId);

  return <Card id="plano-bodega" className="warehouse-card">
    <CardHeader className="warehouse-heading">
      <div><CardTitle>Plano de la bodega</CardTitle><CardDescription>Selecciona una zona o busca un producto para ubicarlo.</CardDescription></div>
      <Button type="button" variant="outline" aria-pressed={zoomed} onClick={() => setZoomed(!zoomed)}>
        {zoomed ? <Minus size={15} aria-hidden /> : <Plus size={15} aria-hidden />}{zoomed ? "Ajustar plano" : "Ampliar plano"}
      </Button>
    </CardHeader>
    <CardContent className="warehouse-content">
      <div className="warehouse-visual">
        <div className="warehouse-viewport" tabIndex={zoomed ? 0 : undefined} role="region" aria-label="Plano interactivo">
          <div className={zoomed ? "warehouse-board warehouse-board-zoomed" : "warehouse-board"}>
            {zones.map(({ id, name, short, compact, box: [col, row, width, height], category }) => (
              <button key={id} type="button" aria-label={name} title={name} aria-pressed={selected?.id === id}
                disabled={!matchIds.has(id)} className={`warehouse-zone warehouse-tone-${category}`}
                style={{ gridColumn: `${col} / span ${width}`, gridRow: `${row} / span ${height}` }}
                onClick={() => setSelectedId(id)}>{compact ? <>
                  <span className="warehouse-label-full">{short}</span><span className="warehouse-label-compact">{compact}</span>
                </> : short}</button>
            ))}
          </div>
        </div>
        <ul className="warehouse-legend" aria-label="Categorías del plano">
          {Object.entries(warehouseCategories).map(([key, label]) =>
            <li key={key} className={`warehouse-tone-${key}`}><i aria-hidden="true" />{label}</li>)}
        </ul>
        <p className="muted">Distribución aproximada tomada del croquis.</p>
      </div>
      <aside className="warehouse-index" aria-label="Buscador y detalle de zonas">
        <label className="warehouse-search">
          <span>Buscar ubicación</span>
          <span className="warehouse-search-field"><Search size={16} aria-hidden="true" /><input type="search" value={search} placeholder="Ej. Pulsar 180, calcomanías"
            onChange={(event) => setSearch(event.currentTarget.value)} /></span>
        </label>
        <div className="warehouse-detail" aria-live="polite">
          {selected ? <>
            <span className={`warehouse-kind warehouse-tone-${selected.category}`}>{warehouseCategories[selected.category]}</span>
            <h3>{selected.name}</h3>
            {selected.contents.length ? <ul>{selected.contents.map((content, index) => <li key={index}>{content}</li>)}</ul> : null}
          </> : <p className="muted"><MapPin size={17} aria-hidden="true" />Selecciona una ubicación.</p>}
        </div>
        {selected && editable ? <details className="log-filter-panel warehouse-editor" key={selected.id}>
          <summary><Pencil size={15} aria-hidden="true" />Editar zona y productos</summary>
          <form action={updateWarehouseZone} key={JSON.stringify([selected.name, selected.contents])}>
            <input type="hidden" name="zone" value={selected.id} />
            <label>Nombre de la zona<input name="name" defaultValue={selected.name} maxLength={warehouseZoneNameLimit} required /></label>
            <label>Productos de la zona<textarea name="products" defaultValue={selected.contents.join("\n")} maxLength={warehouseProductsLimit}
              aria-describedby="warehouse-products-hint" rows={5} /></label>
            <small className="muted" id="warehouse-products-hint">Un producto por línea.</small>
            <Button type="submit">Guardar zona</Button>
          </form>
        </details> : null}
        <div className="warehouse-results">
          <p className="muted" role="status">{matches.length} {matches.length === 1 ? "ubicación" : "ubicaciones"}</p>
          {matches.length ? <ul>{matches.map(({ id, name }) => <li key={id}>
            <button type="button" aria-pressed={selected?.id === id} onClick={() => setSelectedId(id)}>{name}</button>
          </li>)}</ul> : <p className="muted">No encontramos ubicaciones para esa búsqueda.</p>}
        </div>
      </aside>
    </CardContent>
  </Card>;
}
