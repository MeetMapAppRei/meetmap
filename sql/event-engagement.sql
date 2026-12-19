-- Opens and direction taps for a featured-pin pitch.
-- Run once in the Supabase SQL editor. Anonymous visitors can insert a row.
-- Only the account that posted the event can read the counts.

create table if not exists public.event_engagement (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  kind text not null check (kind in ('open', 'directions')),
  created_at timestamptz not null default now()
);

create index if not exists event_engagement_event_kind_idx
  on public.event_engagement (event_id, kind);

alter table public.event_engagement enable row level security;

drop policy if exists "event_engagement_insert" on public.event_engagement;
create policy "event_engagement_insert"
on public.event_engagement
for insert
to anon, authenticated
with check (
  kind in ('open', 'directions')
  and exists (
    select 1 from public.events e
    where e.id = event_id
  )
);

drop policy if exists "event_engagement_select_owner" on public.event_engagement;
create policy "event_engagement_select_owner"
on public.event_engagement
for select
to authenticated
using (
  exists (
    select 1 from public.events e
    where e.id = event_id
      and e.user_id = (select auth.uid())
  )
);

revoke all on public.event_engagement from public, anon, authenticated;
grant insert on public.event_engagement to anon, authenticated;
grant select on public.event_engagement to authenticated;
