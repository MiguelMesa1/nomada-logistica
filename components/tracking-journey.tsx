"use client";

import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type TrackingEvent = { title: string; source: string; date: string; at: string; registered: string; detail?: string };

export function TrackingJourney({ events, number, carrier, route, status, relation, children }: {
  events: TrackingEvent[]; number: string; carrier: string; route: string; status: string; relation: string; children?: ReactNode;
}) {
  const last = events.length - 1;
  const [selected, setSelected] = useState(Math.max(0, last));
  const [playing, setPlaying] = useState(false);
  const rail = useRef<HTMLOListElement>(null);
  const event = events[selected];

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (selected >= last) setPlaying(false);
      else setSelected(selected + 1);
    }, 650);
    return () => clearTimeout(timer);
  }, [last, playing, selected]);

  useEffect(() => {
    const list = rail.current;
    const item = list?.children[selected] as HTMLElement | undefined;
    if (list && item) list.scrollLeft = item.offsetLeft - (list.clientWidth - item.clientWidth) / 2;
  }, [selected]);

  return <>
    <Card className="prototype-panel journey-route" id="effi-consulta">
      <CardHeader>
        <div>
          <CardDescription>{[carrier, number].filter(Boolean).join(" · ")}</CardDescription>
          <CardTitle>{route || "Recorrido de la guía"}</CardTitle>
        </div>
        {last > 0 ? <Button variant="outline" onClick={() => {
          if (!playing) setSelected(0);
          setPlaying(!playing);
        }}>{playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {playing ? "Detener recorrido" : "Reproducir recorrido"}</Button> : null}
      </CardHeader>
      <CardContent>
        <p className="muted">{status}</p>
        {events.length ? <ol className="journey-stations" ref={rail} aria-label="Eventos del recorrido">
          {events.map((item, index) => <li key={index} data-visited={index <= selected}>
            <button type="button" aria-pressed={index === selected} onClick={() => { setPlaying(false); setSelected(index); }}>
              <span className="journey-marker" aria-hidden="true">{index === selected ?
                <Image src="/nomada-avatar.webp" alt="" width={27} height={27} unoptimized /> : null}</span>
              <strong>{item.title}</strong><span>{item.date}</span>
            </button>
          </li>)}
        </ol> : <p className="muted journey-empty">Sin movimientos visibles para esta guía.</p>}
        {children}
      </CardContent>
    </Card>
    {event ? <Card className="journey-event" aria-live={playing ? "off" : "polite"}>
      <CardHeader>
        <div className="journey-event-label"><span>Evento {selected + 1} de {events.length}</span><span className="tag">{event.source}</span></div>
        <CardTitle>{event.title}</CardTitle>
      </CardHeader>
      <CardContent>
        {event.detail ? <p className="record-detail">{event.detail}</p> : null}
        <dl className="tracking-meta journey-event-meta">
          <div><dt>Fecha reportada</dt><dd><time>{event.at}</time></dd></div>
          <div><dt>Registrada</dt><dd>{event.registered}</dd></div>
          <div><dt>Transportadora</dt><dd>{carrier || "Sin identificar"}</dd></div>
          <div><dt>Relación de despacho</dt><dd>{relation || "Sin relación de despacho registrada"}</dd></div>
        </dl>
      </CardContent>
    </Card> : null}
  </>;
}
