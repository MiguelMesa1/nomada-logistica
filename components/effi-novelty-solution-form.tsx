"use client";

import { useActionState, useState } from "react";
import { submitEffiNoveltySolution } from "@/app/effi-novelty-actions";
import type { EffiSolution } from "@/lib/effi-novelty";
import { Button } from "@/components/ui/button";

export function EffiNoveltySolutionForm({ noveltyKey, guide, count, options, dates, recipient }: {
  noveltyKey: string; guide: string; count: string; options: EffiSolution[];
  dates: { min: string; max: string }; recipient: { name: string; address: string; phones: string };
}) {
  const [solution, setSolution] = useState("");
  const [input, setInput] = useState({ description: "", date: "", recipient: recipient.name.slice(0, 50),
    address: recipient.address.slice(0, 100), phones: recipient.phones.slice(0, 40) });
  const [feedback, action, pending] = useActionState(submitEffiNoveltySolution.bind(null, noveltyKey, guide, count), { message: "", ok: false });
  const delivery = options.find(({ id }) => id === solution)?.delivery;
  return <form action={action} className="management-update-form">
    <label>Solución<select name="solution" value={solution} onChange={(event) => setSolution(event.target.value)} required disabled={pending}>
      <option value="">Selecciona una solución</option>
      {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    <label>Descripción de la gestión<textarea name="description" maxLength={1024} required rows={3}
      value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} /></label>
    {delivery ? <>
      <label>Fecha de nueva entrega<input name="date" type="date" min={dates.min} max={dates.max} required
        value={input.date} onChange={(event) => setInput({ ...input, date: event.target.value })} /></label>
      <label>Destinatario<input name="recipient" maxLength={50} required value={input.recipient}
        onChange={(event) => setInput({ ...input, recipient: event.target.value })} /></label>
      <label>Dirección en la misma ciudad<input name="address" maxLength={100} required value={input.address}
        onChange={(event) => setInput({ ...input, address: event.target.value })} /></label>
      <label>Teléfonos<input name="phones" type="tel" minLength={7} maxLength={40} required value={input.phones}
        onChange={(event) => setInput({ ...input, phones: event.target.value })} /></label>
    </> : null}
    {feedback.message ? <p role={feedback.ok ? "status" : "alert"} className={feedback.ok ? "muted" : "warning"}>{feedback.message}</p> : null}
    <Button type="submit" disabled={pending || feedback.ok}>{pending ? "Enviando a Effi…" : "Enviar solución a Effi"}</Button>
  </form>;
}
