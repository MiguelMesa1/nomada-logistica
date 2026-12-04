"use client";

import { useActionState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { syncSourceFromHeader, type HeaderSyncState } from "@/app/logistics-actions";
import type { SourceId } from "@/lib/logistics-sync";

export function SourceSyncButton({ id, name, className, status, children }: {
  id: SourceId; name: string; className: string; status: string; children: ReactNode;
}) {
  const [state, action, pending] = useActionState(syncSourceFromHeader.bind(null, id), "idle");
  const messages: Record<HeaderSyncState, string> = {
    idle: "",
    ok: id === "effi" ? "Corte de guías actualizado." : "Indicadores de Master Key actualizados.",
    busy: "Ya se está sincronizando " + name + ".",
    failed: id === "effi" ? "No se pudo actualizar el corte de guías. Sigue disponible el último corte."
      : "No se pudo consultar " + name + ". Sigue disponible el último corte.",
    unavailable: "La sincronización requiere una sesión de administrador.",
  };
  return <form action={action} className="header-source-sync">
    <button type="submit" className={className} title={"Sincronizar " + name}
      aria-label={pending ? "Sincronizando " + name : status + " · Sincronizar " + name} disabled={pending} aria-busy={pending}>
      {pending ? <span>{name} · Sincronizando…</span> : children}
      <RefreshCw size={14} aria-hidden="true" />
    </button>
    <p className="header-source-feedback" role="status">{pending ? "" : messages[state]}</p>
  </form>;
}
