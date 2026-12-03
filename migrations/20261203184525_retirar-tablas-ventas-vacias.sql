lock table nomada.sales_orders, nomada.post_catalog, nomada.sync_runs, nomada.data_quality_issues
  in access exclusive mode nowait;

do $$
begin
  if row_security_active('nomada.sales_orders'::regclass)
    or row_security_active('nomada.post_catalog'::regclass)
    or row_security_active('nomada.sync_runs'::regclass)
    or row_security_active('nomada.data_quality_issues'::regclass) then
    raise exception 'El rol de migración no puede comprobar todas las filas de ventas';
  end if;

  if exists (select 1 from nomada.sales_orders)
    or exists (select 1 from nomada.post_catalog)
    or exists (select 1 from nomada.sync_runs)
    or exists (select 1 from nomada.data_quality_issues) then
    raise exception 'El histórico de ventas contiene registros y requiere un nuevo respaldo';
  end if;
end;
$$;

drop table nomada.sales_orders, nomada.post_catalog, nomada.sync_runs, nomada.data_quality_issues restrict;
