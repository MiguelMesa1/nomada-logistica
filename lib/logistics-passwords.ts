import { createClient } from "@insforge/sdk";
import { compare, hash } from "bcryptjs";
import { authConfig } from "./auth";
import { database } from "./store";

export const passwordMessages = {
  "clave-guardada": "Contraseña actualizada.",
  "clave-actual": "La contraseña actual del administrador es incorrecta.",
  "clave-politica": "Usa una contraseña diferente que cumpla la política de acceso. El máximo es de 72 bytes.",
  "clave-confirmacion": "Las contraseñas nuevas no coinciden.",
  "clave-usuario": "Selecciona tu propia cuenta o una cuenta de Logística sin perfil de Ventas.",
  "clave-error": "No se pudo cambiar la contraseña. Intenta de nuevo.",
  "clave-demo": "El cambio de contraseña está disponible en cuentas reales.",
} as const;

export async function changeLogisticsPassword(actorId: string, targetId: string, current: string, next: string) {
  const db = database();
  const { rows: [actor] } = await db.query<{ password: string | null }>(
    `select account.password from logistica.users profile join auth.users account on account.id=profile.id
     where profile.id=$1 and profile.active and (profile.role='administrador' or 'administrador'=any(profile.extra_roles))`,
    [actorId],
  );
  if (!actor?.password || !await compare(current, actor.password)) return "clave-actual";

  const config = authConfig();
  if (!config) return "clave-error";
  const { data: policy, error } = await createClient(config).auth.getPublicAuthConfig();
  if (error || !policy) return "clave-error";
  if (!next.trim() || next.length < policy.passwordMinLength || Buffer.byteLength(next, "utf8") > 72 ||
      (actorId === targetId && await compare(next, actor.password)) ||
      (policy.requireNumber && !/[0-9]/.test(next)) ||
      (policy.requireLowercase && !/[a-z]/.test(next)) ||
      (policy.requireUppercase && !/[A-Z]/.test(next)) ||
      (policy.requireSpecialChar && !/[!@#$%^&*()_+\-=[\]{};\\|,.<>/?]/.test(next))) return "clave-politica";

  // InsForge Auth uses bcrypt at cost 10. Persist only the hash and audit the change atomically.
  const nextHash = await hash(next, 10);
  const result = await db.query(
    `with authorized as materialized (
      select id from logistica.users where id=$1 and active and (role='administrador' or 'administrador'=any(extra_roles)) for share
    ), changed as (
      update auth.users target set password=$3, updated_at=now()
      where target.id=$2 and exists (select 1 from authorized)
        and exists (select 1 from logistica.users profile where profile.id=target.id
          and (not profile.self_managed or target.id=$1))
        and (target.id=$1 or not exists (select 1 from nomada.profiles sales where sales.id=target.id))
        and exists (select 1 from auth.users where id=$1 and password=$4)
        and (target.id<>$1 or target.password=$4)
      returning target.id
    )
    insert into logistica.audit(actor,action,target)
    select $1::uuid::text, 'Cambió contraseña', id::text from changed`,
    [actorId, targetId, nextHash, actor.password],
  );
  return result.rowCount ? "clave-guardada" : "clave-usuario";
}
