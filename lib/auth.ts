import { createAuthActions, createServerClient } from "@insforge/sdk/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { authCookieOptions, portalSessionCookie } from "./auth-cookies";
import { portalProfile, portalSessionDigest } from "./portal-sessions";
import { demoProfile } from "./demo";
import type { Profile } from "./sales";
import { demo } from "./store";

export function authConfig() {
  const baseUrl = process.env.INSFORGE_URL;
  const anonKey = process.env.INSFORGE_ANON_KEY;
  return baseUrl && anonKey && process.env.DATABASE_URL ? { baseUrl, anonKey } : null;
}

export async function authActions() {
  const config = authConfig();
  if (!config) return null;
  return createAuthActions({ ...config, cookies: await cookies(), options: authCookieOptions });
}

export const portalIdentity = cache(async () => {
  const config = authConfig();
  const jar = await cookies();
  const token = portalSessionDigest(jar.get(portalSessionCookie)?.value);
  if (!config || !token) return null;
  const { data, error } = await createServerClient({ ...config, cookies: jar }).auth.getCurrentUser();
  return !error && data?.user ? { id: data.user.id, token } : null;
});

export const currentProfile = cache(async (): Promise<Profile | null> => {
  if (demo) return demoProfile;
  const identity = await portalIdentity();
  return identity ? portalProfile<Profile>(identity.id, identity.token, "ventas") : null;
});
