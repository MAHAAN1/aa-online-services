-- Apply after the base A&A schema. The transaction rolls back on a duplicate.
begin;
lock table public.admin_users in share row exclusive mode;
alter table public.admin_users
  add column if not exists email_key text generated always as (lower(btrim(email))) stored,
  add column if not exists current_session_id uuid;
do $$
begin
  if exists (select 1 from public.admin_users group by email_key having count(*) > 1) then
    raise exception 'Duplicate staff email identities exist. Review the affected accounts before retrying.';
  end if;
end $$;
create unique index if not exists admin_users_email_key_unique on public.admin_users(email_key);

-- A credential change concurrent with bcrypt verification must defeat the login.
create or replace function public.start_admin_session(
  p_admin_id uuid, p_email_key text, p_password_hash text, p_session_id uuid
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.admin_users set current_session_id = p_session_id
    where id = p_admin_id and active and email_key = p_email_key
      and password_hash = p_password_hash and p_session_id is not null;
  return found;
end $$;
revoke all on function public.start_admin_session(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.start_admin_session(uuid,text,text,uuid) to service_role;

create or replace function public.revoke_changed_admin_session() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.active is distinct from old.active or new.password_hash is distinct from old.password_hash
      or lower(btrim(new.email)) is distinct from lower(btrim(old.email)) then
    new.current_session_id := null;
  end if;
  return new;
end $$;
revoke all on function public.revoke_changed_admin_session() from public, anon, authenticated;
create or replace trigger revoke_changed_admin_session before update of active, password_hash, email
  on public.admin_users for each row execute function public.revoke_changed_admin_session();
commit;
