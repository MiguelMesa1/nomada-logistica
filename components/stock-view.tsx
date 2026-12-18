import Link from "next/link";
import { Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { deleteStockItem, registerStockItem, stockMovement, updateStockItem } from "@/app/logistics-actions";
import { StockDialog, StockMovementFields } from "@/components/stock-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { StockItem, WorkRecord } from "@/lib/logistics";
import { number } from "@/lib/format";

const stockPath = "/?modulo=insumos";
const stamp = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" });

export function StockView({ stock, records, query, feedback }: {
  stock: StockItem[]; records: WorkRecord[]; query: URLSearchParams; feedback?: string;
}) {
  const requested = query.get("operacion");
  const action = requested ?? (query.has("egreso") ? "egreso" : "");
  const withdrawal = action === "egreso";
  const creating = action === "crear";
  const editing = action === "editar";
  const deleting = action === "eliminar";
  const choices = withdrawal ? stock.filter((item) => item.quantity > 0) : stock;
  const itemId = query.get("insumo") ?? query.get("egreso");
  const picked = choices.find((item) => item.id === itemId);
  const canWithdraw = stock.some((item) => item.quantity > 0);
  const title = editing ? "Editar insumo" : deleting ? "Eliminar insumo" : creating ? "Crear insumo" : withdrawal ? "Registrar egreso" : "Registrar ingreso";

  return <>
    <div className="stock-toolbar">
      {stock.length ? <Link className={buttonVariants()} href={stockPath + "&operacion=ingreso"} prefetch={false}><Plus aria-hidden="true" />Ingreso</Link> :
        <Button disabled><Plus aria-hidden="true" />Ingreso</Button>}
      {canWithdraw ? <Link className={buttonVariants({ variant: "outline" }) + " stock-out"} href={stockPath + "&operacion=egreso"} prefetch={false}><Minus aria-hidden="true" />Egreso</Link> :
        <Button className="stock-out" variant="outline" disabled><Minus aria-hidden="true" />Egreso</Button>}
      <Link className="text-link stock-create" href={stockPath + "&operacion=crear"} prefetch={false}><Plus size={16} aria-hidden="true" />Crear insumo</Link>
    </div>
    <div className="stock-overview">
      <Card id="existencias" className="prototype-panel">
        <CardHeader><CardTitle>Saldo actual</CardTitle></CardHeader>
        <CardContent>
          {stock.length ? <ul className="stock-list" aria-label="Saldo actual">
            {stock.map((item) => {
              const tone = item.quantity === 0 || item.quantity < item.minimum ? "low" : item.quantity < item.minimum * 1.5 ? "near" : "ok";
              const maximum = Math.max(item.quantity, item.minimum * 2, 1);
              return <li key={item.id} className={"stock-balance-row stock-" + tone}>
                <div className="stock-balance-line">
                  <strong>{item.name}</strong>
                  <div className="stock-item-controls">
                    <strong className="stock-balance-quantity">{number(item.quantity)} <small>{item.unit}</small></strong>
                    <Link className={buttonVariants({ size: "icon" })} href={stockPath + "&operacion=ingreso&insumo=" + item.id}
                      aria-label={"Registrar ingreso de " + item.name} aria-haspopup="dialog" prefetch={false} scroll={false}>
                      <Plus size={18} aria-hidden="true" />
                    </Link>
                    {item.quantity > 0 ? <Link className={buttonVariants({ variant: "outline", size: "icon" })} href={stockPath + "&operacion=egreso&insumo=" + item.id}
                      aria-label={"Registrar egreso de " + item.name} aria-haspopup="dialog" prefetch={false} scroll={false}>
                      <Minus size={18} aria-hidden="true" />
                    </Link> : <Button variant="outline" size="icon" aria-label={"Registrar egreso de " + item.name} disabled>
                      <Minus size={18} aria-hidden="true" />
                    </Button>}
                  </div>
                </div>
                <progress aria-label={"Saldo de " + item.name} value={item.quantity} max={maximum} />
                <div className="stock-balance-line stock-item-footer">
                  <small>Mínimo {number(item.minimum)} {item.unit}{item.quantity === 0 ? " · Agotado" : tone === "low" ? " · Reponer" : ""}</small>
                  <div className="stock-item-management">
                    <Link className="text-link" href={stockPath + "&operacion=editar&insumo=" + item.id}
                      aria-label={"Editar " + item.name} aria-haspopup="dialog" prefetch={false} scroll={false}><Pencil size={15} aria-hidden="true" />Editar</Link>
                    <Link className="text-link stock-delete-link" href={stockPath + "&operacion=eliminar&insumo=" + item.id}
                      aria-label={"Eliminar " + item.name} aria-haspopup="dialog" prefetch={false} scroll={false}><Trash2 size={15} aria-hidden="true" />Eliminar</Link>
                  </div>
                </div>
              </li>;
            })}
          </ul> : <p className="muted">Todavía no hay insumos registrados.</p>}
        </CardContent>
      </Card>
      <Card className="prototype-panel">
        <CardHeader><CardTitle>Movimientos (Kardex)</CardTitle></CardHeader>
        <CardContent>
          {records.length ? <ul className="stock-list stock-movements" aria-label="Movimientos de insumos">
            {records.map((record) => <li key={record.id}>
              <span className={record.value < 0 ? "stock-sign stock-sign-out" : "stock-sign"} aria-hidden="true">{record.value < 0 ? "−" : "+"}</span>
              <div><strong>{record.value < 0 ? "−" : "+"}{number(Math.abs(record.value))} · {record.title}</strong>
                <small>{record.state} · {record.detail} · {record.author}</small><small>Saldo {record.review}</small>
              </div>
              <time dateTime={new Date(record.at).toISOString()}>{stamp.format(new Date(record.at))}</time>
            </li>)}
          </ul> : <p className="muted">Todavía no hay movimientos.</p>}
        </CardContent>
      </Card>
    </div>
    {creating || (editing || deleting) && picked || (action === "ingreso" || withdrawal) && choices.length ? <StockDialog key={action + (picked?.id ?? "")} title={title} closeHref={stockPath}>
      {feedback ? <p role="status" className="message">{feedback}</p> : null}
      {creating ? <form action={registerStockItem} className="stock-entry-form" aria-label={title}>
        <label>Nombre<input name="name" maxLength={100} placeholder="Ej. Cajas M" required /></label>
        <label>Unidad de medida<input name="unit" maxLength={40} placeholder="Ej. unidades" required /></label>
        <label>Cantidad inicial<input name="quantity" type="number" min="0" max="10000000" step="0.01" defaultValue="0" required /></label>
        <label>Stock mínimo<input name="minimum" type="number" min="0" max="10000000" step="0.01" defaultValue="0" required /></label>
        <Button type="submit">Crear insumo</Button>
      </form> : editing && picked ? <form action={updateStockItem} className="stock-entry-form" aria-label={title}>
        <input type="hidden" name="id" value={picked.id} />
        <label className="stock-entry-wide">Nombre<input name="name" maxLength={100} defaultValue={picked.name} required autoFocus /></label>
        <label className="stock-entry-wide">Unidad de medida<input name="unit" maxLength={40} defaultValue={picked.unit} required /></label>
        <p className="stock-entry-wide muted">El saldo y el mínimo conservan su valor numérico al cambiar la unidad.</p>
        <Button type="submit">Guardar cambios</Button>
      </form> : deleting && picked ? <form action={deleteStockItem} className="stock-entry-form stock-delete-form" aria-label={title}>
        <input type="hidden" name="id" value={picked.id} />
        <input type="hidden" name="name" value={picked.name} />
        <input type="hidden" name="unit" value={picked.unit} />
        <input type="hidden" name="balance" value={picked.quantity.toFixed(2)} />
        <p className="stock-entry-wide">Se eliminará <strong>{picked.name}</strong> del saldo actual. Su historial permanecerá en el Kardex.</p>
        <p className="stock-entry-wide">Saldo actual <strong>{number(picked.quantity)} {picked.unit}</strong></p>
        <Button type="submit" className="stock-delete-confirm" name="confirm" value="yes">Confirmar eliminación</Button>
        <Link className={buttonVariants({ variant: "outline" })} href={stockPath} prefetch={false} scroll={false}>Cancelar</Link>
      </form> : <form action={stockMovement} className="stock-entry-form" aria-label={title}>
        <input type="hidden" name="movement" value={withdrawal ? "Egreso" : "Ingreso"} />
        <StockMovementFields items={choices} initial={picked?.id ?? ""} withdrawal={withdrawal} />
        <Button type="submit">{title}</Button>
      </form>}
    </StockDialog> : null}
  </>;
}
