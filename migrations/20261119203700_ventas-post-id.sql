create schema if not exists nomada;

create table nomada.sales_orders (
  id text primary key, date date not null, post text not null, city text not null,
  original_city text not null, region text not null, amount numeric(18,2) not null check (amount >= 0),
  status text not null, updated timestamptz, ingested_at timestamptz not null default now()
);
create index sales_orders_date on nomada.sales_orders (date);

create table nomada.post_catalog (
  id text primary key, name text not null, campaign text not null, product text not null, active boolean not null
);

create table nomada.profiles (
  id uuid primary key references auth.users(id) on delete cascade, name text not null, role text not null
    check (role in ('principal','analista','comercial','visualizador')),
  active boolean not null default true, export boolean not null default false,
  sync boolean not null default false, catalog boolean not null default false
);

create table nomada.sync_runs (
  id uuid primary key, at timestamptz not null default now(),
  status text not null check (status in ('exitosa','fallida')),
  received integer not null, accepted integer not null, errors integer not null,
  duration integer not null, message text
);
create index sync_runs_at on nomada.sync_runs (at desc);

create table nomada.data_quality_issues (
  run_id uuid not null references nomada.sync_runs (id), kind text not null, reference text not null, detail text not null
);
create index quality_run on nomada.data_quality_issues (run_id);

create table nomada.audit_logs (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  actor text not null, action text not null, target text not null
);

alter table nomada.sales_orders enable row level security;
alter table nomada.post_catalog enable row level security;
alter table nomada.profiles enable row level security;
alter table nomada.sync_runs enable row level security;
alter table nomada.data_quality_issues enable row level security;
alter table nomada.audit_logs enable row level security;
revoke all on schema nomada from public;
