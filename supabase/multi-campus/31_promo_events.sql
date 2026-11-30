-- 31: Partner-deal funnel tracking (first partner: Harvest Pizzeria Granville).
--
-- The banner in js/components/PartnerPromo.js reports four steps per student:
--   view     banner shown
--   open     tapped "Click for code" (popup opened)
--   copy     pressed "Copy code"
--   continue pressed "Continue to Harvest" (left for Toast)
-- Each student counts at most once per step per day (America/New_York), so
-- reloads don't inflate numbers. Students can only log for themselves, through
-- log_promo_event(); nobody can read the table directly. Admins read totals
-- through promo_funnel(). Actual redemptions of the code are only visible in
-- the partner's Toast Discounts report.

create table if not exists public.promo_events (
  id bigint generated always as identity primary key,
  promo_id text not null check (promo_id ~ '^[a-z0-9-]{3,60}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id),
  event text not null check (event in ('view', 'open', 'copy', 'continue')),
  day date not null default (now() at time zone 'America/New_York')::date,
  created_at timestamptz not null default now(),
  unique (promo_id, user_id, event, day)
);

create index if not exists promo_events_promo_day_idx on public.promo_events (promo_id, day);

alter table public.promo_events enable row level security;
-- No policies on purpose: all access goes through the two functions below.
revoke all on public.promo_events from anon, authenticated;

-- Log one step for the signed-in student. Silently ignores repeats.
create or replace function public.log_promo_event(p_promo_id text, p_event text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  insert into public.promo_events (promo_id, user_id, school_id, event)
  values (p_promo_id, auth.uid(), public.current_school_id(), p_event)
  on conflict (promo_id, user_id, event, day) do nothing;
end;
$$;

revoke execute on function public.log_promo_event(text, text) from public, anon;
grant execute on function public.log_promo_event(text, text) to authenticated;

-- Admin-only totals: unique students per step, overall and per day.
create or replace function public.promo_funnel(p_promo_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'not authorized';
  end if;

  select jsonb_build_object(
    'promo_id', p_promo_id,
    'totals', (
      select jsonb_build_object(
        'view',     count(distinct user_id) filter (where event = 'view'),
        'open',     count(distinct user_id) filter (where event = 'open'),
        'copy',     count(distinct user_id) filter (where event = 'copy'),
        'continue', count(distinct user_id) filter (where event = 'continue'))
      from public.promo_events where promo_id = p_promo_id),
    'days', coalesce((
      select jsonb_agg(d order by d->>'day' desc)
      from (
        select jsonb_build_object(
          'day', day,
          'view',     count(*) filter (where event = 'view'),
          'open',     count(*) filter (where event = 'open'),
          'copy',     count(*) filter (where event = 'copy'),
          'continue', count(*) filter (where event = 'continue')) as d
        from public.promo_events
        where promo_id = p_promo_id
        group by day
      ) per_day), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

revoke execute on function public.promo_funnel(text) from public, anon;
grant execute on function public.promo_funnel(text) to authenticated;

-- Quick check from the SQL editor (bypasses the admin check):
-- select event, count(distinct user_id) from promo_events
-- where promo_id = 'harvest-granville-2026' group by event;
