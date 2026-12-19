-- Featured / promoted pins are admin-only until paid promotion ships.
-- Owners can still edit their events. Only moderation admins (or the service role)
-- can change events.featured. Non-admin inserts are forced to featured = false.

create or replace function app_private.guard_event_featured()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if jwt_role = 'service_role'
     or current_user in ('postgres', 'supabase_admin')
     or app_private.is_moderator() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.featured := false;
    return new;
  end if;

  if new.featured is distinct from old.featured then
    raise exception 'Only admins can change featured'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists events_guard_featured on public.events;
create trigger events_guard_featured
before insert or update on public.events
for each row
execute function app_private.guard_event_featured();

revoke all on function app_private.guard_event_featured() from public, anon, authenticated;
