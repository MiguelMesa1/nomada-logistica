create table logistica.calcas (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  reference text not null default '' check (length(reference) <= 80),
  brand text not null check (length(trim(brand)) between 1 and 80),
  quantity integer not null check (quantity between 0 and 10000000),
  photo bytea check (octet_length(photo) between 1 and 1048576),
  photo_at timestamptz,
  updated_at timestamptz not null default now(),
  check ((photo is null) = (photo_at is null))
);
alter table logistica.calcas enable row level security;
revoke all on logistica.calcas from anon, authenticated;
