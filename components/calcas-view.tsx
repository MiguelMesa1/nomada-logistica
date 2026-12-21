import Link from "next/link";
import { ImagePlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { CalcaControls, CalcaDelete, CalcaEditor } from "./calcas-controls";
import { StockDialog } from "./stock-dialog";
import { Button, buttonVariants } from "./ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { canManageCalcas, type LogisticsProfile } from "@/lib/logistics";
import { listCalcas } from "@/lib/calcas-store";
import { initialCalcaModels } from "@/lib/calca-models";
import { number } from "@/lib/format";

const key = (value: string) => value.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es-CO");
export async function CalcasView({ profile, query }: { profile: LogisticsProfile; query: URLSearchParams }) {
  const items = await listCalcas();
  const editable = canManageCalcas(profile.role);
  const search = (query.get("buscar") ?? "").trim().slice(0,120), brand = query.get("marca") ?? "";
  const brands = [...new Set<string>([...initialCalcaModels, ...items.map(item => item.brand)])];
  const visible = items.filter(item => (!brand || item.brand === brand) &&
    (!search || key([item.name,item.reference,item.brand].join(" ")).includes(key(search))));
  const params = new URLSearchParams({ modulo:"calcas" });
  if (search) params.set("buscar",search);
  if (brand) params.set("marca",brand);
  const path = "/?" + params;
  const selected = editable ? items.find(item => item.id === query.get("editar")) : undefined;
  const deleting = editable ? items.find(item => item.id === query.get("eliminar")) : undefined;
  const creating = editable && query.get("nuevo") === "1";
  return <>
    <Card className="calcas-toolbar">
      <CardHeader><div><CardTitle>Inventario de calcas</CardTitle><p className="muted">{number(visible.length)} referencias · {number(visible.reduce((sum,item) => sum + item.quantity,0))} unidades</p></div>
        {editable ? <Link href={path + "&nuevo=1"} className={buttonVariants()}><Plus size={18}/> Nueva calca</Link> : <span className="tag">Solo consulta</span>}
      </CardHeader>
      <CardContent><form action="/" className="calcas-filters">
        <input type="hidden" name="modulo" value="calcas"/>
        <label>Buscar<input type="search" name="buscar" defaultValue={search} placeholder="Nombre, ID o marca" maxLength={120}/></label>
        <label>Marca / modelo<select name="marca" defaultValue={brand}><option value="">Todos los modelos</option>{brands.map(name => <option key={name}>{name}</option>)}</select></label>
        <Button type="submit" variant="outline"><Search size={16}/> Buscar</Button>
        {search || brand ? <Link href="/?modulo=calcas" className="text-link">Limpiar</Link> : null}
      </form></CardContent>
    </Card>
    <div className="calcas-grid">
      {visible.map(item => <Card key={item.id} className="calca-card">
        <CardContent>
          <div className="calca-card-top">
            {item.photo_version ? <a className="calca-picture" href={"/api/logistica/calcas/foto?id=" + item.id + "&v=" + encodeURIComponent(item.photo_version)} target="_blank" rel="noreferrer">
              {/* The authenticated photo route serves a bounded WebP directly. */}
              <img loading="lazy" alt={"Foto de " + item.name} src={"/api/logistica/calcas/foto?id=" + item.id + "&v=" + encodeURIComponent(item.photo_version)}/>
            </a> : <div className="calca-picture calca-placeholder"><ImagePlus size={28}/></div>}
            <div className="calca-description"><span className="tag">{item.brand}</span><h3>{item.name}</h3>{item.reference ? <small className="muted">ID {item.reference}</small> : null}
              {editable ? <div className="stock-item-management">
                <Link href={path + "&editar=" + item.id} className="text-link"><Pencil size={14}/> Editar</Link>
                <Link href={path + "&eliminar=" + item.id} className="text-link stock-delete-link" aria-label={"Eliminar " + item.name}><Trash2 size={14}/> Eliminar</Link>
              </div> : null}
            </div>
          </div>
          <div className="calca-quantity"><span>Existencias</span><strong>{number(item.quantity)}</strong><small className={item.quantity === 0 ? "log-badge log-badge-danger" : "muted"}>{item.quantity === 0 ? "Agotado" : "unidades"}</small></div>
          {editable ? <CalcaControls item={item}/> : null}
        </CardContent>
      </Card>)}
    </div>
    {!visible.length ? <Card><CardContent><p className="empty">{items.length ? "No hay referencias que coincidan con los filtros." : "Todavía no hay calcas registradas."}</p></CardContent></Card> : null}
    {creating || selected ? <StockDialog title={selected ? "Editar calca" : "Nueva calca"} closeHref={path}><CalcaEditor item={selected} models={brands}/></StockDialog> : null}
    {deleting ? <StockDialog title="Eliminar calca" closeHref={path}><CalcaDelete item={deleting}/></StockDialog> : null}
  </>;
}
