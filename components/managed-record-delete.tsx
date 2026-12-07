import { Trash2 } from "lucide-react";
import { deleteManagedRecord } from "@/app/logistics-actions";
import { Button } from "@/components/ui/button";

export function ManagedRecordDelete({ id, type }: { id: string; type: "pqrs" | "oficina" }) {
  const noun = type === "pqrs" ? "caso de Movimientos trans" : "gestión de oficina";
  return <details className="managed-record-delete">
    <summary><Trash2 size={14} aria-hidden="true" />Eliminar {noun}</summary>
    <form className="task-delete-panel" action={deleteManagedRecord} aria-label={"Confirmar eliminación de " + noun}>
      <input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} />
      <p>Se eliminarán el registro, su historial y la evidencia adjunta.</p>
      <Button name="confirm" value="yes" type="submit" variant="outline" className="task-delete-button">Confirmar eliminación</Button>
    </form>
  </details>;
}
