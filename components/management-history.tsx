import { randomUUID } from "node:crypto";
import { EvidenceInput } from "@/components/evidence-input";
import { PendingSubmit } from "@/components/pending-submit";
import { workflow, type WorkRecord } from "@/lib/logistics";
import { evidenceError } from "@/lib/evidence-limits";

const stamp = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Bogota" });

export function ContactField() {
  return <label>Próximo contacto (hora de Colombia)<input type="datetime-local" name="contact" /></label>;
}

export function ManagementSubmission() {
  return <input type="hidden" name="submission" value={randomUUID()} />;
}

export function ManagementUpdateFields({ type, state, noteId }: { type: "pqrs" | "oficina"; state?: string; noteId: string }) {
  return <>
    <ManagementSubmission />
    <label>Estado de la gestión<select name="state" defaultValue="">
      <option value="">{state ? "Mantener · " + state : "Estado inicial · " + workflow[type][0]}</option>
      {workflow[type].map((option) => <option key={option}>{option}</option>)}
    </select></label>
    <label htmlFor={noteId}>{type === "oficina" ? "Agregar observación" : "Observación"}<textarea id={noteId} name="note" rows={3} maxLength={1200} placeholder="Escribe una observación de la gestión" /></label>
    <ContactField />
    <EvidenceInput />
    <PendingSubmit label="Guardar actualización" />
  </>;
}

export function ManagementFeedback({ notice }: { notice: string | null }) {
  const text = notice === "gestion-guardada" || notice === "observacion-oficina-guardada" ? "Actualización guardada."
    : notice === "gestion-ocupada" ? "La gestión ya está asignada a otra persona."
    : notice === "gestion-archivo" ? evidenceError
    : notice === "gestion-invalida" || notice === "observacion-oficina-invalida"
      ? "Indica un estado, una observación o un adjunto. Para resolver o cerrar un caso de Movimientos trans, agrega una observación." : "";
  return text ? <p className="office-panel-feedback" role="status">{text}</p> : null;
}

function ManagementNote({ entry }: { entry: WorkRecord }) {
  return <>
    <small>{stamp.format(new Date(entry.at))} · {entry.author}</small>
    {entry.detail ? <p>{entry.detail}</p> : null}
    {entry.attachment ? <a className="office-panel-link" href={"/api/logistica/evidencia?id=" + entry.id}>Descargar evidencia</a> : null}
  </>;
}

export function LatestManagementNote({ entry }: { entry?: WorkRecord }) {
  return <section className="management-latest">
    <h3>Última actualización</h3>
    {entry ? <ManagementNote entry={entry} /> : <p className="office-empty">Aún no hay actualizaciones.</p>}
  </section>;
}

export function ManagementHistory({ entries, title = "Historial de la gestión" }: { entries: WorkRecord[]; title?: string }) {
  const visible = entries.filter(({ detail, attachment }) => detail || attachment);
  return <>
    <h3>{title}</h3>
    {visible.length ? <ol className="office-note-history">{visible.map((entry) => <li key={entry.id}><ManagementNote entry={entry} /></li>)}</ol>
      : <p className="office-empty">Aún no hay actualizaciones.</p>}
  </>;
}
