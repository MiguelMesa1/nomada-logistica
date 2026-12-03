"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StockItem } from "@/lib/logistics";
import { number } from "@/lib/format";
import { otherStockReason, stockMovementReasons, stockReasonDetailLimit } from "@/lib/stock-movement-reasons";

export function StockDialog({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} aria-labelledby={heading} className="stock-dialog"
    onCancel={(event) => { event.preventDefault(); router.replace(closeHref, { scroll: false }); }}>
    <div className="stock-dialog-heading">
      <h2 id={heading}>{title}</h2>
      <Button size="icon" variant="ghost" aria-label="Cerrar" onClick={() => router.replace(closeHref, { scroll: false })}><X size={20} aria-hidden="true" /></Button>
    </div>
    {children}
  </dialog>;
}

export function StockMovementFields({ items, initial, withdrawal }: { items: StockItem[]; initial: string; withdrawal: boolean }) {
  const [id, setId] = useState(initial);
  const [reason, setReason] = useState("");
  const selected = items.find((item) => item.id === id);
  const max = withdrawal && selected ? Math.min(selected.quantity, 1e7) : 1e7;
  const reasons = stockMovementReasons[withdrawal ? "Egreso" : "Ingreso"];
  return <>
    <label>Insumo<select name="id" value={id} onChange={(event) => setId(event.target.value)} required>
      <option value="" disabled>Selecciona un insumo</option>
      {items.map((item) => <option key={item.id} value={item.id}>{item.name} · {number(item.quantity)} {item.unit}</option>)}
    </select></label>
    <label>{withdrawal ? "Cantidad a retirar" : "Cantidad"}<input name="quantity" type="number" min="0.01" max={max} step="0.01" autoFocus={Boolean(initial)} required /></label>
    <label className="stock-entry-wide">Motivo<select name="reason" value={reason} onChange={(event) => setReason(event.target.value)} required>
      <option value="" disabled>Selecciona un motivo</option>
      {reasons.map((option) => <option key={option} value={option}>{option}</option>)}
      <option value={otherStockReason}>Otro motivo</option>
    </select></label>
    {reason === otherStockReason ? <label className="stock-entry-wide">Describe el motivo
      <input name="reasonDetail" maxLength={stockReasonDetailLimit} required />
    </label> : null}
  </>;
}
