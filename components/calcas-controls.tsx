"use client";

import { useActionState, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { adjustCalcaAction, saveCalcaAction } from "@/app/calcas-actions";
import { Button } from "@/components/ui/button";
import type { Calca } from "@/lib/calcas-store";

export function CalcaControls({ item }: { item: Calca }) {
  const [message, action, pending] = useActionState(adjustCalcaAction,"");
  return <form action={action} className="calca-counter">
    <input type="hidden" name="id" value={item.id}/>
    <Button type="submit" variant="outline" name="direction" value="-" disabled={pending || item.quantity === 0}
      aria-label={"Disminuir " + item.name}><Minus size={20}/></Button>
    <label className="calca-step"><span>Unidades por ajuste</span><input name="amount" type="number" inputMode="numeric" min="1" max="10000000" defaultValue="1" required/></label>
    <Button type="submit" name="direction" value="+" disabled={pending || item.quantity >= 10000000}
      aria-label={"Aumentar " + item.name}><Plus size={20}/></Button>
    {message || pending ? <small className="calca-status" role="status">{pending ? "Guardando…" : message}</small> : null}
  </form>;
}

export function CalcaEditor({ item, models }: { item?: Calca; models: string[] }) {
  const [message, action, pending] = useActionState(saveCalcaAction,"");
  const [model, setModel] = useState(item?.brand ?? "");
  const custom = model === "__otro__";
  return <form action={action} className="stock-entry-form">
    {item ? <input type="hidden" name="id" value={item.id}/> : null}
    <label className="stock-entry-wide">Nombre<input name="name" maxLength={120} required autoFocus defaultValue={item?.name} placeholder="Ej. Pulsar 180 azul"/></label>
    <label>Marca / modelo<select name={custom ? undefined : "brand"} value={model} onChange={event => setModel(event.target.value)} required>
      <option value="" disabled>Selecciona el modelo</option>
      {models.map(name => <option key={name}>{name}</option>)}
      <option value="__otro__">Otro modelo…</option>
    </select></label>
    {custom ? <label>Nuevo modelo<input name="brand" maxLength={80} required placeholder="Nombre del modelo"/></label> : null}
    <label>ID (opcional)<input name="reference" maxLength={80} defaultValue={item?.reference} placeholder="Referencia interna"/></label>
    {!item ? <label>Cantidad inicial<input type="number" name="quantity" min="0" max="10000000" step="1" defaultValue="0" required/></label> : null}
    <label className="stock-entry-wide">{item?.photo_version ? "Cambiar foto" : "Foto de la calca"}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/heic"/></label>
    {message ? <p className="stock-entry-wide message" role="status">{message}</p> : null}
    <Button type="submit" disabled={pending}>{pending ? "Guardando…" : item ? "Guardar cambios" : "Crear referencia"}</Button>
  </form>;
}
