alter table logistica.users
  add column avatar_id smallint check (avatar_id between 1 and 20);
