import { createAdminClient } from "@insforge/sdk";
import type { LogisticsRole } from "./logistics";
import { database } from "./store";

export function accountAdminClient() {
  const baseUrl = process.env.INSFORGE_URL;
  const apiKey = process.env.INSFORGE_API_KEY;
  return baseUrl && apiKey ? createAdminClient({ baseUrl, apiKey }) : null;
}

export async function createLogisticsAccount(actor: string, account: {
  email: string; name: string; password: string; role: LogisticsRole; extraRoles: LogisticsRole[]; avatar: number;
}) {
  const admin = accountAdminClient();
  if (!admin) return "usuario-config";
  const { email, name, password, role, extraRoles, avatar } = account;
  const db = database();
  const existing = await db.query("select 1 from auth.users where lower(email)=$1", [email]);
  if (existing.rowCount) return "usuario-existe";

  const { data, error } = await admin.auth.signUp({ email, name, password, autoConfirm: true });
  if (error?.statusCode === 409 || error?.error === "AUTH_EMAIL_EXISTS") return "usuario-existe";
  if (error?.statusCode === 400 || error?.statusCode === 422) return "usuario-validacion";
  const id = data?.user?.id;
  if (error || !id) {
    console.warn("Falló el alta de usuario en InsForge", { status: error?.statusCode ?? null });
    if (error?.statusCode === 401 || error?.statusCode === 403) return "usuario-auth-permiso";
    if (error?.statusCode === 429) return "usuario-auth-limite";
    return "usuario-error";
  }

  try {
    const saved = await db.query(`with authorized as materialized (
      select id from logistica.users where id=$1 and active and (role='administrador' or 'administrador'=any(extra_roles)) for share
    ), created as (
      insert into logistica.users(id,name,role,active,avatar_id,extra_roles)
      select $2,$3,$4,true,$5,$6::text[] from authorized returning id
    )
    insert into logistica.audit(actor,action,target)
    select $1::uuid::text,'Creó usuario',id::text from created`, [actor, id, name, role, avatar, extraRoles]);
    if (saved.rowCount) return "usuario-creado";
  } catch {
    console.warn("No se confirmó el vínculo del usuario de InsForge con el perfil logístico");
    // A lost response can hide a committed write. Verify before rolling back the Auth account.
    const committed = await db.query("select 1 from logistica.users where id=$1", [id]).catch(() => null);
    if (!committed) return "usuario-incompleto";
    if (committed.rowCount) return "usuario-creado";
  }

  const removed = await admin.getHttpClient().delete("/api/auth/users", {
    body: JSON.stringify({ userIds: [id] }),
  }).then(() => true, () => false);
  console.warn("Se canceló el alta del perfil logístico", { authAccountRemoved: removed });
  return removed ? "usuario-error" : "usuario-incompleto";
}
