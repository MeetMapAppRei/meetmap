-- Paid meet promotion. $9.99 placement from purchase day through the event date,
-- and only when the meet is within 14 days.

alter table public.events
  add column if not exists featured_from date,
  add column if not exists featured_until date;

create table if not exists public.event_promotions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_session_id text unique,
  amount_cents integer not null default 999,
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'expired', 'canceled')),
  featured_from date,
  featured_until date,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists event_promotions_event_id_idx
  on public.event_promotions (event_id, created_at desc);

alter table public.event_promotions enable row level security;

drop policy if exists "event_promotions_select_own" on public.event_promotions;
create policy "event_promotions_select_own"
on public.event_promotions
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.event_promotions from public, anon, authenticated;
grant select on public.event_promotions to authenticated;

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
    new.featured_from := null;
    new.featured_until := null;
    return new;
  end if;

  if new.featured is distinct from old.featured
     or new.featured_from is distinct from old.featured_from
     or new.featured_until is distinct from old.featured_until then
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
