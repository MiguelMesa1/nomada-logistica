import { createAdminClient } from "@insforge/sdk";
import { compare } from "bcryptjs";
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
  const existing = await db.query<{ id: string; recovery_password: string | null }>(`
    select account.id, case when profile.id is null and account.email_verified then account.password end as recovery_password
    from auth.users account left join logistica.users profile on profile.id=account.id
    where lower(account.email)=$1 limit 2`, [email]);
  const previous = existing.rows[0];
  if (existing.rows.length > 1) return "usuario-existe";
  if (previous && (!previous.recovery_password || !await compare(password, previous.recovery_password))) {
    return "usuario-existe";
  }

  let id = previous?.id;
  if (!previous) {
    const { data, error } = await admin.auth.signUp({ email, name, password, autoConfirm: true });
    if (error?.statusCode === 409 || error?.error === "AUTH_EMAIL_EXISTS") return "usuario-existe";
    if (error?.statusCode === 400 || error?.statusCode === 422) return "usuario-validacion";
    if (error || !data) {
      console.warn("Falló el alta de usuario en InsForge", { status: error?.statusCode ?? null });
      if (error?.statusCode === 401 || error?.statusCode === 403) return "usuario-auth-permiso";
      if (error?.statusCode === 429) return "usuario-auth-limite";
      return "usuario-error";
    }
    // InsForge can confirm an admin-created account without returning a user in the response.
    id = data.user?.id;
  }

  try {
    const saved = await db.query(`with authorized as materialized (
      select id from logistica.users where id=$1 and active and (role='administrador' or 'administrador'=any(extra_roles)) for share
    ), verified_account as materialized (
      select id from auth.users where lower(email)=$7 and email_verified
        and ($2::uuid is null or id=$2)
        and ($8::text is null or password=$8)
    ), created as (
      insert into logistica.users(id,name,role,active,avatar_id,extra_roles)
      select verified_account.id,$3,$4,true,$5,$6::text[] from authorized cross join verified_account
      where (select count(*) from verified_account)=1
      on conflict (id) do nothing returning id
    )
    insert into logistica.audit(actor,action,target)
    select $1::uuid::text,'Creó usuario',id::text from created`,
    [actor, id ?? null, name, role, avatar, extraRoles, email, previous?.recovery_password ?? null]);
    if (saved.rowCount) return "usuario-creado";
  } catch {
    console.warn("No se confirmó el vínculo del usuario de InsForge con el perfil logístico");
  }
  const linked = await db.query(`select 1 from logistica.users profile join auth.users account on account.id=profile.id
    where lower(account.email)=$1 and ($2::uuid is null or account.id=$2)`, [email, id ?? null]).catch(() => null);
  return linked?.rowCount ? "usuario-existe" : "usuario-incompleto";
}
