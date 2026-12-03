alter table logistica.evidence
  alter column content drop not null,
  add column object_key text unique,
  add column object_url text,
  add column size_bytes integer check (size_bytes between 1 and 5242880),
  add constraint evidence_location_check check (
    (content is not null and object_key is null and object_url is null and size_bytes is null)
    or (content is null and object_key is not null and object_url is not null and size_bytes is not null)
  );

create table logistica.evidence_cleanup (
  object_key text primary key,
  ready_at timestamptz not null,
  deleting boolean not null default false
);
alter table logistica.evidence_cleanup enable row level security;

create function logistica.track_evidence_object() returns trigger
language plpgsql set search_path = pg_catalog as $$
declare
  old_key text;
  new_key text;
begin
  if tg_op <> 'INSERT' then old_key := old.object_key; end if;
  if tg_op <> 'DELETE' then new_key := new.object_key; end if;
  if new_key is distinct from old_key then
    if new_key is not null then
      delete from logistica.evidence_cleanup
      where object_key = new_key and ready_at > clock_timestamp() and not deleting;
      if not found then raise exception 'Evidence upload reservation missing or expired'; end if;
    end if;
    if old_key is not null then
      insert into logistica.evidence_cleanup(object_key, ready_at, deleting) values(old_key, now(), true);
    end if;
  end if;
  return null;
end;
$$;

create trigger evidence_object_lifecycle
after insert or update or delete on logistica.evidence
for each row execute function logistica.track_evidence_object();
