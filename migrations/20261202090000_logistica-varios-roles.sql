alter table logistica.users
  add column extra_roles text[] not null default '{}',
  add constraint logistics_users_extra_roles_valid check (
    extra_roles <@ array['administrador', 'bodega', 'pqrs', 'recuperacion']::text[]
    and array_position(extra_roles, null) is null
    and not (role = any(extra_roles))
  );
