import { database, demo } from "./store";
import { logybotTextModels } from "./logybot-model-catalog";

const configId = "c06989cf-31e7-4edd-a9a0-c28135a22148";
export const logybotModelSettingsUrl = "/?modulo=administracion&modelos=1";

export async function getLogybotModel() {
  const fallback = process.env.OPENAI_LOGISTICS_MODEL?.trim() || "gpt-4.1-mini";
  if (demo) return fallback;
  const { rows } = await database().query<{ title: string }>(
    "select title from logistica.records where id=$1 and type='logybot:model'", [configId],
  );
  return rows[0]?.title || fallback;
}

export async function listLogybotModels(): Promise<{ models: string[]; error?: "missing" | "permission" | "unavailable" }> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (demo || !key) return { models: [], error: "missing" };
  try {
    const response = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: "Bearer " + key }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401 || response.status === 403) return { models: [], error: "permission" };
    if (!response.ok) return { models: [], error: "unavailable" };
    const body = await response.json() as { data?: unknown };
    return Array.isArray(body.data) ? { models: logybotTextModels(body.data) } : { models: [], error: "unavailable" };
  } catch {
    return { models: [], error: "unavailable" };
  }
}

export async function storeLogybotModel(model: string, actorId: string) {
  const result = await database().query(`with authorized as materialized (
    select id,name from logistica.users where id=$1 and active and (role='administrador' or 'administrador'=any(extra_roles)) for share
  ), saved as (
    insert into logistica.records as config(id,type,title,state,author)
    select $2,'logybot:model',$3,'Activo',name from authorized
    on conflict(id) do update set title=excluded.title,author=excluded.author,updated=now()
    where config.type='logybot:model'
    returning title
  )
  insert into logistica.audit(actor,action,target)
  select $1::uuid::text,'Cambió modelo de Logybot a ' || title,title from saved`, [actorId, configId, model]);
  return Boolean(result.rowCount);
}
