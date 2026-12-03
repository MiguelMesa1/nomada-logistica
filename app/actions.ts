"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { authActions } from "@/lib/auth";
import { portalSessionCookie, portalSessionCookieOptions } from "@/lib/auth-cookies";
import { createPortalSession, loginCredential, revokePortalSession } from "@/lib/portal-sessions";
import { demo } from "@/lib/store";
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
  jar.set(portalSessionCookie, session, portalSessionCookieOptions);
  jar.delete(logisticsRoleCookie);
  redirect("/");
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
