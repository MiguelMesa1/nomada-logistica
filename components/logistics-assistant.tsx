"use client";

import Image from "next/image";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import { askLogisticsAssistant } from "@/app/logistics-assistant-actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { canAccess, type LogisticsRole, type Module } from "@/lib/logistics";

type Chat = { turns: { question: string; answer: string }[]; context?: string; error?: string };
const emptyChat: Chat = { turns: [] };
const examples: readonly [Module, string][] = [
  ["novedades", "¿Cuántas novedades pendientes hay?"],
  ["oficina", "¿Cuántas guías están pendientes de retiro en oficina?"],
  ["destinos", "Entregas de ayer por transportadora"],
  ["destinos", "Pedidos a Bogotá en octubre"],
  ["guias", "Despachos de esta semana"],
  ["destinos", "¿Cómo consulto la cobertura contraentrega?"],
  ["destinos", "Envíos a Bogotá en el mes pasado"],
];

function LogybotAvatar({ size }: { size: number }) {
  return <Image className="logybot-avatar" src="/nomada-avatar.webp" alt="" width={size} height={size} unoptimized />;
}

export function LogisticsAssistant({ enabled, role, floating = false, inHeader = false }: { enabled: boolean; role: LogisticsRole; floating?: boolean; inHeader?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const launchButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [chat, send, pending] = useActionState(async (previous: Chat, form: FormData): Promise<Chat> => {
    form.set("previous", previous.context ?? "");
    const reply = await askLogisticsAssistant(form);
    if (!reply.question || !reply.answer) return { ...previous, error: reply.error };
    setDraft("");
    return { turns: [...previous.turns, { question: reply.question, answer: reply.answer }], context: reply.context ?? reply.question };
  }, emptyChat);
  useEffect(() => {
    if (floating && open) closeButton.current?.focus();
  }, [floating, open]);
  useEffect(() => {
    if ((!floating || open) && thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [chat, floating, open, pending]);
  useEffect(() => {
    if (!floating) return;
    function minimizeOnLeave() {
      if (document.hidden) setOpen(false);
    }
    document.addEventListener("visibilitychange", minimizeOnLeave);
    return () => document.removeEventListener("visibilitychange", minimizeOnLeave);
  }, [floating]);

  function close() {
    setOpen(false);
    launchButton.current?.focus();
  }

  const panel = <Card className="assistant-panel"><CardHeader>
    <div className="coverage-title">
      <LogybotAvatar size={44} />
      <div><CardTitle id={id + "-titulo"}>{floating ? "Logybot" : "Consulta logística"}</CardTitle>
        <CardDescription>{pending ? "Escribiendo…" : "Asistente de logística de Nómada"}</CardDescription></div>
    </div>
    {floating ? <Button ref={closeButton} size="icon" variant="ghost" aria-label="Cerrar conversación" onClick={close}><X size={19} aria-hidden="true" /></Button> : null}
  </CardHeader><CardContent>
    <div className="assistant-thread" ref={thread} role="log" aria-label="Conversación con Logybot">
      <p className="assistant-bubble assistant-bubble-bot">{enabled ? "Hola, soy Logybot. ¿En qué puedo ayudarte con la logística de Nómada?" :
        "Para activar Logybot, configura OPENAI_API_KEY en el servidor de la app."}</p>
      {chat.turns.map(({ question, answer }, index) => <div className="assistant-turn" key={index}>
        <p className="assistant-bubble assistant-bubble-user"><span className="sr-only">Tú: </span>{question}</p>
        <p className="assistant-bubble assistant-bubble-bot"><span className="sr-only">Logybot: </span>{answer}</p>
      </div>)}
      {pending ? <div className="assistant-turn">
        <p className="assistant-bubble assistant-bubble-user"><span className="sr-only">Tú: </span>{draft.trim()}</p>
        <p className="assistant-bubble assistant-bubble-bot assistant-typing">
          <span className="sr-only">Logybot está escribiendo…</span>
          <span className="assistant-typing-dots" aria-hidden="true"><i /><i /><i /></span>
        </p>
      </div> : null}
    </div>
    {enabled ? <form className="assistant-form" action={send}>
      {!pending && chat.error ? <p className="warning" role="alert">{chat.error}</p> : null}
      {!pending && !chat.turns.length && !draft ? <div className="assistant-examples" aria-label="Preguntas de ejemplo">
        {examples.filter(([module]) => canAccess(role, module)).slice(0, 3).map(([, example]) => <button key={example} type="button"
          onClick={(event) => { setDraft(example); event.currentTarget.form?.querySelector("textarea")?.focus(); }}>{example}</button>)}
      </div> : null}
      <div className="assistant-composer">
        <label className="sr-only" htmlFor={id + "-pregunta"}>Pregunta</label>
        <textarea id={id + "-pregunta"} name="question" rows={2} maxLength={500} required readOnly={pending} value={draft}
          onChange={(event) => setDraft(event.target.value)} placeholder="Escribe un mensaje…" enterKeyHint="send"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!pending && draft.trim()) event.currentTarget.form?.requestSubmit();
          }} />
        <Button type="submit" size="icon" disabled={pending || !draft.trim()} aria-label="Enviar mensaje"><Send size={19} aria-hidden="true" /></Button>
      </div>
    </form> : null}
  </CardContent></Card>;
  if (!floating) return panel;

  return <div className={inHeader ? "floating-logybot header-logybot" : "floating-logybot"}>
    <div id={id + "-panel"} className="floating-logybot-panel" role="dialog" aria-labelledby={id + "-titulo"} hidden={!open}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}>{panel}</div>
    <Button className="floating-logybot-launcher" ref={launchButton} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={id + "-panel"} aria-label={open ? "Minimizar Logybot" : "Abrir Logybot"}
      onClick={() => open ? close() : setOpen(true)}>
      <LogybotAvatar size={36} />Logybot
    </Button>
  </div>;
}
