import { createHash, randomBytes } from "node:crypto";
import type { QueryResultRow } from "pg";
import { database } from "./database";
import { portalSessionMaxAge } from "./auth-cookies";

const digest = (token: string) => createHash("sha256").update(token).digest();
const credentialHash = "sha256(convert_to(account.password, 'UTF8'))";

export function portalSessionDigest(token: string | undefined) {
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : null;
}

export async function loginCredential(email: string) {
  const { rows } = await database().query<{ id: string; credential: Buffer }>(
    `select account.id, ${credentialHash} as credential
     from auth.users account where lower(account.email) = lower($1) and account.password is not null`,
    [email],
  );
  return rows;
}

export async function createPortalSession(id: string, credential: Buffer) {
  const token = randomBytes(32).toString("base64url");
  const { rows: [session] } = await database().query<{ destination: "/" | "/ventas" }>(
    `with eligible as (
      select account.id, case when exists (select 1 from logistica.users where id=account.id and active)
        then '/' when exists (select 1 from nomada.profiles where id=account.id and active)
        then '/ventas' end as destination
      from auth.users account where account.id=$1 and ${credentialHash}=$2
    ), cleaned as (
      delete from logistica.portal_sessions where token_hash in (
        select token_hash from logistica.portal_sessions where expires_at <= now()
        order by expires_at limit 100 for update skip locked
      )
    ), created as (
      insert into logistica.portal_sessions (token_hash, user_id, credential_hash, expires_at)
      select $3, id, $2, now() + $4::int * interval '1 second' from eligible where destination is not null returning user_id
    ) select destination from eligible join created on eligible.id=created.user_id`,
    [id, credential, digest(token), portalSessionMaxAge],
  );
  return session ? { token, destination: session.destination } : null;
}

export async function revokePortalSession(token: string | undefined) {
  const hash = portalSessionDigest(token);
  if (hash) await database().query("delete from logistica.portal_sessions where token_hash=$1", [hash]);
}

export async function portalProfile<Profile extends QueryResultRow>(id: string, token: Buffer, scope: "ventas" | "logistica") {
  const profiles = scope === "ventas" ? "nomada.profiles" : "logistica.users";
  const { rows: [profile] } = await database().query<Profile>(
    `select profile.* from logistica.portal_sessions session
      join auth.users account on account.id=session.user_id
      join ${profiles} profile on profile.id=account.id
      where session.token_hash=$1 and session.user_id=$2 and session.expires_at > now()
        and session.credential_hash=${credentialHash} and profile.active`,
    [token, id],
  );
  return profile ?? null;
}
