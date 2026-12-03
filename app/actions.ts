"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { authActions, currentProfile } from "@/lib/auth";
import { portalSessionCookie, portalSessionCookieOptions } from "@/lib/auth-cookies";
import { createPortalSession, loginCredential, revokePortalSession } from "@/lib/portal-sessions";
import { can, database, demo, isForeignKeyViolation } from "@/lib/store";
import { syncSales } from "@/lib/sync";
import { roleNames } from "@/lib/sales";
import { logisticsRoleCookie } from "@/lib/logistics";

export async function login(form: FormData) {
  if (demo) redirect("/");
  const actions = await authActions();
  if (!actions) redirect("/login?error=config");
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password || email.length > 254 || password.length > 1024) redirect("/login?error=acceso");
  const credentials = await loginCredential(email).catch(() => null);
  if (!credentials) redirect("/login?error=servicio");
  const { data, error } = await actions.signInWithPassword({ email, password });
  if (error || !data?.user) redirect("/login?error=acceso");
  const credential = credentials.find(({ id }) => id === data.user.id);
  const session = credential ? await createPortalSession(data.user.id, credential.credential).catch(() => null) : null;
  if (!session) {
    await actions.signOut();
    redirect("/login?error=acceso");
  }
  const jar = await cookies();
  jar.set(portalSessionCookie, session.token, portalSessionCookieOptions);
  jar.delete(logisticsRoleCookie);
  redirect(session.destination);
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(portalSessionCookie)?.value;
  jar.delete(portalSessionCookie);
  jar.delete(logisticsRoleCookie);
  if (!demo) {
    await revokePortalSession(token).catch(() => console.warn("No se pudo revocar la sesión del portal."));
    await (await authActions())?.signOut();
  }
  redirect("/login");
}

export async function manualSync() {
  const profile = await currentProfile();
  if (!profile || demo || !can(profile, "sync")) redirect("/ventas?notice=denied");
  const result = await syncSales(profile.id);
  redirect("/ventas?view=calidad&notice=" + result);
}

export async function updateProfile(form: FormData) {
  const profile = await currentProfile();
  if (!profile || demo || profile.role !== "principal") redirect("/ventas?notice=denied");
  const id = String(form.get("id") ?? "");
  const role = String(form.get("role") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || !Object.hasOwn(roleNames, role) ||
    !name || name.length > 100 || id.toLowerCase() === profile.id.toLowerCase() || role === "principal") redirect("/ventas?view=administracion&notice=invalid");
  const result = await database().query(`with authorized as materialized (
    select id from nomada.profiles where id=$7::uuid and active and role='principal' for share
  ), changed as (
    insert into nomada.profiles(id,name,role,active,export,sync,catalog)
    select $1::uuid,$2,$3,$4,$5,$6,false from authorized
    on conflict(id) do update set name=excluded.name,role=excluded.role,active=excluded.active,export=excluded.export,sync=excluded.sync
    where nomada.profiles.role <> 'principal' returning id
  ) insert into nomada.audit_logs(actor,action,target) select $7::uuid::text,'Permisos actualizados',id::text from changed`,
  [id, name, role, form.has("active"), role === "analista" && form.has("export"), role === "analista" && form.has("sync"), profile.id])
    .catch((error: unknown) => {
      if (isForeignKeyViolation(error)) return null;
      throw error;
    });
  redirect("/ventas?view=administracion&notice=" + (result?.rowCount ? "saved" : "invalid"));
}
