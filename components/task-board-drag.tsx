"use client";

import { useEffect, useRef, useState, useTransition, type PointerEvent, type ReactNode } from "react";
import { moveTaskFromBoard } from "@/app/logistics-actions";

type Drag = {
  pointerId: number;
  card: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  width: number;
  grabX: number;
  grabY: number;
};

function dropTarget(card: HTMLElement, x: number, y: number) {
  const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-task-drop]");
  return target && target.closest(".task-board-drag") === card.closest(".task-board-drag") &&
    (target.dataset.taskDrop !== card.dataset.taskState || Boolean(target.dataset.taskOwner && target.dataset.taskOwner !== card.dataset.taskAssignee)) ? target : null;
}

type Destination = { state: string; label: string; tone: string };

export function TaskBoardDrag({ children, destinations }: { children: ReactNode; destinations: readonly Destination[] }) {
  const drag = useRef<Drag | null>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const suppressClick = useRef(false);
  const picked = useRef<HTMLElement | null>(null);
  const [hasPicked, setHasPicked] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, startSave] = useTransition();

  function highlight(target: HTMLElement | null) {
    if (target === hovered.current) return;
    hovered.current?.removeAttribute("data-task-target");
    hovered.current = target;
    target?.setAttribute("data-task-target", "");
  }

  function stop() {
    drag.current?.card.removeAttribute("data-task-dragging");
    drag.current = null;
    cancelAnimationFrame(scroll.current);
    highlight(null);
    board.current?.removeAttribute("data-dragging");
    if (preview.current) {
      preview.current.hidden = true;
      preview.current.replaceChildren();
    }
  }

  function pick(card: HTMLElement | null) {
    picked.current?.removeAttribute("data-task-picked");
    picked.current?.querySelector("[data-task-handle]")?.setAttribute("aria-pressed", "false");
    picked.current = card;
    card?.setAttribute("data-task-picked", "");
    card?.querySelector("[data-task-handle]")?.setAttribute("aria-pressed", "true");
    setHasPicked(Boolean(card));
  }

  function submitStage(card: HTMLElement, destination: HTMLElement) {
    const { taskDrop: stage, taskOwner: owner } = destination.dataset;
    const reassigned = owner && owner !== card.dataset.taskAssignee ? owner : undefined;
    if (saving || !stage || stage === card.dataset.taskState && !reassigned) return;
    const form = card.querySelector<HTMLFormElement>(".task-stage-form");
    const id = form?.querySelector<HTMLInputElement>("input[name=id]")?.value;
    if (!id) return;
    const remainsOverdue = card.hasAttribute("data-overdue") && !["Completada", "Cancelada"].includes(stage);
    pick(null);
    destination.setAttribute("data-task-saving-to", "");
    setMessage("Moviendo a " + stage + "…");
    startSave(async () => {
      try {
        const saved = await moveTaskFromBoard(id, stage, reassigned);
        setMessage(saved && stage === "Completada" ? "Tarea movida a Completadas." :
          saved ? "Tarea actualizada · " + stage + (reassigned ? " · " + reassigned : "") +
          (remainsOverdue ? " · Sigue en Atrasadas por su vencimiento." : "") : "No se pudo mover la tarea.");
      } catch {
        setMessage("No se pudo mover la tarea. Intenta nuevamente.");
      } finally { destination.removeAttribute("data-task-saving-to"); }
    });
  }

  function scrollAtEdge() {
    const current = drag.current;
    if (!current?.moved) return;
    const delta = current.y < 52 ? -12 : current.y > window.innerHeight - 52 ? 12 : 0;
    if (delta) {
      window.scrollBy(0, delta);
    }
    const scroller = board.current?.querySelector(".task-person-scroll");
    const bounds = scroller?.getBoundingClientRect();
    if (bounds && current.y >= bounds.top && current.y <= bounds.bottom) {
      if (current.x >= Math.min(bounds.right, window.innerWidth) - 34) scroller?.scrollBy(10, 0);
      if (current.x <= Math.max(bounds.left, 0) + 34) scroller?.scrollBy(-10, 0);
    }
    highlight(dropTarget(current.card, current.x, current.y));
    if (preview.current) {
      const x = Math.max(6, Math.min(current.x - current.grabX, window.innerWidth - current.width - 6));
      const y = Math.max(6, Math.min(current.y - current.grabY, window.innerHeight - 60));
      preview.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    scroll.current = requestAnimationFrame(scrollAtEdge);
  }

  useEffect(() => () => cancelAnimationFrame(scroll.current), []);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (saving || event.button !== 0 || !event.isPrimary || !(event.target instanceof Element)) return;
    const handle = event.target.closest<HTMLButtonElement>("[data-task-handle]");
    const card = event.target.closest<HTMLElement>("[data-task-card]");
    if (!card || !handle) return;
    suppressClick.current = false;
    const { pointerId, clientX: x, clientY: y } = event;
    const bounds = card.getBoundingClientRect();
    drag.current = { pointerId, startX: x, startY: y, x, y, card, moved: false,
      width: Math.min(bounds.width, window.innerWidth - 12), grabX: x - bounds.left, grabY: y - bounds.top };
    handle.setPointerCapture(pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!current.moved && Math.hypot(x - current.startX, y - current.startY) < 7) return;
    current.x = x;
    current.y = y;
    if (!current.moved) {
      current.moved = true;
      current.card.setAttribute("data-task-dragging", "");
      board.current?.setAttribute("data-dragging", "");
      if (preview.current) {
        const sections = current.card.querySelectorAll(":scope > .task-card-heading, :scope > .task-card-meta");
        preview.current.replaceChildren(...[...sections].map((section) => section.cloneNode(true)));
        preview.current.style.width = current.width + "px";
        preview.current.hidden = false;
      }
      scrollAtEdge();
    }
  }

  function drop(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const target = current.moved ? dropTarget(current.card, event.clientX, event.clientY) : null;
    suppressClick.current = current.moved;
    stop();
    if (target) submitStage(current.card, target);
  }

  return <div ref={board} className="task-board-drag" data-task-selection={hasPicked || undefined}
    onPointerDown={start} onPointerMove={move} onPointerUp={drop}
    onPointerCancel={(event) => { if (drag.current?.pointerId === event.pointerId) stop(); }}
    onLostPointerCapture={(event) => { if (drag.current?.pointerId === event.pointerId) stop(); }}
    onKeyDown={(event) => {
      if (event.key === "Escape") { if (drag.current) stop(); if (picked.current) pick(null); }
    }}
    onClickCapture={(event) => {
      if (!(event.target instanceof Element)) return;
      const handle = event.target.closest("[data-task-handle]");
      if (handle) {
        if (suppressClick.current && event.detail !== 0) return;
        const card = handle.closest<HTMLElement>("[data-task-card]");
        pick(card === picked.current ? null : card);
        if (event.detail === 0 && picked.current) {
          const board = event.currentTarget;
          requestAnimationFrame(() => board.querySelector<HTMLElement>(".task-move-destinations [data-task-choose]")?.focus());
        }
        return;
      }
      const target = event.target.closest("[data-task-choose]")?.closest<HTMLElement>("[data-task-drop]");
      if (!target || !picked.current) return;
      event.preventDefault();
      submitStage(picked.current, target);
    }}>
    <span className="sr-only" role="status">{hasPicked ? "Elige la etapa de destino para la tarea seleccionada." : ""}</span>
    <p className="task-move-feedback muted" role="status">{message}</p>
    {children}
    <div className="task-move-dock" role="group" aria-label="Cambiar estado de la tarea">
      <div className="task-move-dock-heading"><strong>Mover tarea</strong>{hasPicked ? <button type="button" onClick={() => {
        const handle = picked.current?.querySelector<HTMLElement>("[data-task-handle]");
        pick(null);
        handle?.focus();
      }}>Cancelar</button> : null}</div>
      <div className="task-move-destinations">
        {destinations.map(({ state, label, tone }) => <button key={state} type="button" className={`task-stage-${tone}`}
          data-task-drop={state} data-task-choose>{state === "Completada" ? "Completar" : label}</button>)}
      </div>
    </div>
    <div ref={preview} className="task-entry task-drag-preview" hidden inert aria-hidden="true" />
  </div>;
}
