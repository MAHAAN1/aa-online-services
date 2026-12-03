-- On a fresh install these legacy routines do not exist.
do $migration$
begin
  if to_regprocedure('public.delete_expired_files()') is not null then
    revoke execute on function public.delete_expired_files() from public, anon, authenticated;
    grant execute on function public.delete_expired_files() to service_role;
    alter function public.delete_expired_files() set search_path = pg_catalog, public, pg_temp;
  end if;
  if to_regprocedure('public.update_service_application_timestamp()') is not null then
    alter function public.update_service_application_timestamp() set search_path = pg_catalog, pg_temp;
  end if;
end
$migration$;
