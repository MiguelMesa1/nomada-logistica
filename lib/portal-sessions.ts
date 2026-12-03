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
  const { rowCount } = await database().query(
    `with cleaned as (
      delete from logistica.portal_sessions where token_hash in (
        select token_hash from logistica.portal_sessions where expires_at <= now()
        order by expires_at limit 100 for update skip locked
      )
    ) insert into logistica.portal_sessions (token_hash, user_id, credential_hash, expires_at)
      select $3, account.id, $2, now() + $4::int * interval '1 second'
      from auth.users account join logistica.users profile on profile.id=account.id
      where account.id=$1 and ${credentialHash}=$2 and profile.active`,
    [id, credential, digest(token), portalSessionMaxAge],
  );
  return rowCount ? token : null;
}

export async function revokePortalSession(token: string | undefined) {
  const hash = portalSessionDigest(token);
  if (hash) await database().query("delete from logistica.portal_sessions where token_hash=$1", [hash]);
}

export async function portalProfile<Profile extends QueryResultRow>(id: string, token: Buffer) {
  const { rows: [profile] } = await database().query<Profile>(
    `select profile.* from logistica.portal_sessions session
      join auth.users account on account.id=session.user_id
      join logistica.users profile on profile.id=account.id
      where session.token_hash=$1 and session.user_id=$2 and session.expires_at > now()
        and session.credential_hash=${credentialHash} and profile.active`,
    [token, id],
  );
  return profile ?? null;
}
