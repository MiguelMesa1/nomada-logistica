do $$
begin
  if not exists (select from pg_roles where rolname = 'nomada_effi_returns') then
    create role nomada_effi_returns nologin;
  end if;
end
$$;

-- The production project installed this function before recording the migration.
do $migration$
declare
  existing regprocedure := to_regprocedure('logistica.save_effi_return_snapshot(timestamptz,jsonb)');
begin
  if existing is not null then
    if not has_schema_privilege('nomada_effi_returns', 'logistica', 'usage')
       or not has_function_privilege('nomada_effi_returns', existing, 'execute') then
      raise exception 'The existing Effi snapshot function is missing its runtime grants';
    end if;
    return;
  end if;

create function logistica.save_effi_return_snapshot(consulted_at timestamptz, indicator jsonb)
returns void
language sql
security definer
set search_path = pg_catalog
as $$
  insert into logistica.sources(id, at, status, payload)
  select 'effi-returns:' || left(indicator->>'from', 7), consulted_at, 'ok', indicator
  where indicator->>'from' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-01$'
    and left(indicator->>'from', 7) = left(indicator->>'to', 7)
    and consulted_at is not null
  on conflict (id) do update set at=excluded.at, status=excluded.status, payload=excluded.payload
  where logistica.sources.at <= excluded.at
$$;

revoke all on function logistica.save_effi_return_snapshot(timestamptz, jsonb) from public;
grant usage on schema logistica to nomada_effi_returns;
grant execute on function logistica.save_effi_return_snapshot(timestamptz, jsonb) to nomada_effi_returns;
end
$migration$;
