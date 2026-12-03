import { cookies } from "next/headers";
import { cache } from "react";
import { portalIdentity } from "./auth";
import { readAvatar } from "./avatars";
import { logisticsRoleCookie, roles, withActiveLogisticsRole, type LogisticsProfile, type LogisticsRole } from "./logistics";
import { demo } from "./store";
import { portalProfile } from "./portal-sessions";

export const logisticsProfile = cache(async (): Promise<LogisticsProfile | null> => {
  const jar = await cookies();
  if (demo) {
    const value = jar.get("nomada-demo-role")?.value ?? "";
    const role = Object.hasOwn(roles, value) ? value as LogisticsRole : "administrador";
    const avatar_id = readAvatar(jar.get("nomada-demo-avatar-" + role)?.value);
    const name = jar.get("nomada-demo-name-" + role)?.value || (role === "administrador" ? "Diana Ruiz" : roles[role]);
    return { id: "demo-" + role, name, role, active: true, avatar_id };
  }
  const identity = await portalIdentity();
  if (!identity) return null;
  const profile = await portalProfile<LogisticsProfile>(identity.id, identity.token, "logistica");
  return profile ? withActiveLogisticsRole(profile, jar.get(logisticsRoleCookie)?.value) : null;
});
