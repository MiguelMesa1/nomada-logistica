create table logistica.portal_sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_hash bytea not null,
  expires_at timestamptz not null
);

create index portal_sessions_expiry on logistica.portal_sessions (expires_at);
alter table logistica.portal_sessions enable row level security;
revoke all on logistica.portal_sessions from public, anon, authenticated;
