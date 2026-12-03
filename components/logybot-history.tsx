import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LogisticsProfile } from "@/lib/logistics";
import { logisticsChatHistory } from "@/lib/logistics-store";

const date = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export async function LogybotHistory({ actor, users, query }: { actor: LogisticsProfile; users: LogisticsProfile[]; query: URLSearchParams }) {
  if (actor.role !== "administrador") return null;
  const open = query.get("chats") === "1";
  const requested = query.get("empleado");
  const user = users.find(({ id }) => id === requested)?.id ?? "";
  const raw = Number(query.get("paginaChat"));
  const page = Number.isSafeInteger(raw) && raw >= 1 && raw <= 2147483647 ? raw : 1;
  const rows = open ? await logisticsChatHistory(actor, user, page) : [];
  const historyLink = (index: number) => "/?" + new URLSearchParams({ modulo: "administracion", chats: "1", empleado: user, paginaChat: String(index) }) + "#historial-logybot";
  return <Card id="historial-logybot">
    <CardHeader><div className="coverage-title"><span className="coverage-emblem"><MessageSquare size={21} aria-hidden="true" /></span>
      <div><CardTitle>Historial de Logybot</CardTitle><CardDescription>Preguntas y respuestas de los usuarios por fecha y tema.</CardDescription></div></div>
      <Link prefetch={false} className="button button-outline" href={open ? "/?modulo=administracion#historial-logybot" : historyLink(1)}>
        {open ? "Cerrar historial" : "Ver historial"}
      </Link>
    </CardHeader>
    {open ? <CardContent><form className="filters" action="/">
      <input type="hidden" name="modulo" value="administracion" /><input type="hidden" name="chats" value="1" />
      <label>Usuario<select name="empleado" defaultValue={user}>
        <option value="">Todos</option>{users.filter(({ role }) => role !== "bodega").map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <Button type="submit" variant="outline">Filtrar</Button>
    </form>
    {rows.length ? <div className="record-list">{rows.slice(0, 25).map((row) => <details className="record" key={row.id}>
      <summary><strong>{row.author}</strong><span className="muted">{row.title} · {date.format(new Date(row.at))}</span></summary>
      <div className="record-body assistant-history-entry"><strong>Pregunta</strong><p>{row.detail}</p>
        <strong>Respuesta de Logybot</strong><p>{row.review}</p></div>
    </details>)}</div> : <p className="empty">No hay conversaciones para mostrar.</p>}
    {page > 1 || rows.length > 25 ? <div className="log-links">
      {page > 1 ? <Link className="button button-outline" href={historyLink(page - 1)} prefetch={false}>Anterior</Link> : null}
      {rows.length > 25 ? <Link className="button button-outline" href={historyLink(page + 1)} prefetch={false}>Siguiente</Link> : null}
    </div> : null}
    </CardContent> : null}
  </Card>;
}
