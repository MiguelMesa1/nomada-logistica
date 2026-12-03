create schema logistica;
revoke all on schema logistica from public;

create table logistica.users (
  id uuid primary key references auth.users(id) on delete cascade, name text not null, role text not null
    check (role in ('administrador','bodega','pqrs','recuperacion')), active boolean not null default true
);
create table logistica.records (
  id uuid primary key, type text not null, title text not null, state text not null, guide text not null default '',
  detail text not null default '', due text not null default '', priority text not null default '',
  assigned text not null default '', value numeric(12,2) not null default 0, review text not null default '',
  author text not null, at timestamptz not null default now(), updated timestamptz not null default now()
);
create index logistics_records_type on logistica.records(type, at desc);
create table logistica.evidence (
  record_id uuid primary key references logistica.records(id), content_type text not null,
  content bytea not null check (octet_length(content) between 1 and 2097152)
);
create table logistica.stock (
  id uuid primary key, name text not null unique, unit text not null,
  quantity numeric(12,2) not null check (quantity >= 0), minimum numeric(12,2) not null check (minimum >= 0)
);
create table logistica.audit (
  id bigint generated always as identity primary key, actor text not null, action text not null,
  target text not null, at timestamptz not null default now()
);
create table logistica.guides (
  id text primary key, payload jsonb not null, updated timestamptz not null default now()
);
create index logistics_guide_created on logistica.guides ((payload->>'created'));
create table logistica.sources (
  id text primary key, at timestamptz, status text not null check (status in ('ok','failed')),
  payload jsonb
);
alter table logistica.users enable row level security;
alter table logistica.records enable row level security;
alter table logistica.evidence enable row level security;
alter table logistica.stock enable row level security;
alter table logistica.audit enable row level security;
alter table logistica.guides enable row level security;
alter table logistica.sources enable row level security;
