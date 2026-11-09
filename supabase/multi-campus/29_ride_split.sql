-- 29: Ride split board. Idempotent. Run AFTER 28_service_categories_v2.sql.
--
-- A student posts a trip (campus -> airport, or back) they plan to take by
-- Uber, Lyft or taxi; other students on the same campus join until the seats
-- are full; everyone pays their share to whoever booked the ride. DormGlide
-- only matches riders. It never books transport and never handles money.
--
-- Tables
--   ride_splits        one row per posted trip (campus-scoped like products)
--   ride_split_riders  one row per student who joined (the poster is implicit)
--
-- Security model
--   * RLS keeps every read inside the reader's campus.
--   * Clients insert/delete only their own rows. Seat limits, "no joining your
--     own ride", "no joining a closed or departed ride" are enforced by
--     SECURITY DEFINER triggers, because a joiner cannot lock or update a ride
--     they do not own.

create table if not exists public.ride_splits (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  poster_name text null,
  origin text not null,
  destination text not null,
  depart_at timestamptz not null,
  flex_note text null,
  seats integer not null default 3,          -- riders wanted in addition to the poster
  est_fare_cents integer null,               -- poster's estimate of the whole fare
  note text null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

alter table public.ride_splits drop constraint if exists ride_splits_status_check;
alter table public.ride_splits add constraint ride_splits_status_check
  check (status in ('open', 'closed'));
alter table public.ride_splits drop constraint if exists ride_splits_seats_check;
alter table public.ride_splits add constraint ride_splits_seats_check
  check (seats between 1 and 5);
alter table public.ride_splits drop constraint if exists ride_splits_fare_check;
alter table public.ride_splits add constraint ride_splits_fare_check
  check (est_fare_cents is null or est_fare_cents between 100 and 100000);
alter table public.ride_splits drop constraint if exists ride_splits_text_check;
alter table public.ride_splits add constraint ride_splits_text_check
  check (char_length(origin) between 2 and 80
     and char_length(destination) between 2 and 80
     and (flex_note is null or char_length(flex_note) <= 60)
     and (note is null or char_length(note) <= 300)
     and (poster_name is null or char_length(poster_name) <= 80));

create index if not exists ride_splits_school_depart_idx
  on public.ride_splits (school_id, status, depart_at);

create table if not exists public.ride_split_riders (
  ride_id uuid not null references public.ride_splits(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rider_name text null,
  joined_at timestamptz not null default now(),
  primary key (ride_id, user_id)
);
alter table public.ride_split_riders drop constraint if exists ride_split_riders_name_check;
alter table public.ride_split_riders add constraint ride_split_riders_name_check
  check (rider_name is null or char_length(rider_name) <= 80);
create index if not exists ride_split_riders_user_idx on public.ride_split_riders (user_id);

-- Guard: posting a ride
create or replace function public.guard_ride_split_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  open_count integer;
begin
  new.school_id := public.current_school_id();     -- never trust a client-sent campus
  if new.school_id is null then
    raise exception 'Finish joining your campus before posting a ride.' using errcode = 'P0001';
  end if;
  new.status := 'open';
  new.created_at := now();
  if new.depart_at <= now() then
    raise exception 'Pick a departure time in the future.' using errcode = 'P0001';
  end if;
  if new.depart_at > now() + interval '180 days' then
    raise exception 'Pick a departure time within the next 6 months.' using errcode = 'P0001';
  end if;
  select count(*) into open_count
    from public.ride_splits
   where user_id = new.user_id and status = 'open' and depart_at > now();
  if open_count >= 5 then
    raise exception 'You already have 5 open rides. Close one first.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ride_split_post on public.ride_splits;
create trigger trg_ride_split_post
before insert on public.ride_splits
for each row execute function public.guard_ride_split_post();

-- Guard: editing a ride. The owner may close/reopen it and fix details, but
-- may not move it to another campus, hand it to someone else, or shrink the
-- seats below the riders already in.
create or replace function public.guard_ride_split_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  taken integer;
begin
  new.id := old.id;
  new.school_id := old.school_id;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  select count(*) into taken from public.ride_split_riders where ride_id = old.id;
  if new.seats < taken then
    raise exception 'Riders have already joined. Seats cannot go below %.', taken using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ride_split_update on public.ride_splits;
create trigger trg_ride_split_update
before update on public.ride_splits
for each row execute function public.guard_ride_split_update();

-- Guard: joining a ride. Locks the ride row so two students tapping Join at
-- the same moment cannot both take the last seat.
create or replace function public.guard_ride_split_join()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.ride_splits%rowtype;
  taken integer;
begin
  select * into r from public.ride_splits where id = new.ride_id for update;
  if not found or r.school_id is distinct from public.current_school_id() then
    raise exception 'This ride is no longer available.' using errcode = 'P0001';
  end if;
  if r.user_id = new.user_id then
    raise exception 'This is your own ride.' using errcode = 'P0001';
  end if;
  if r.status <> 'open' then
    raise exception 'This ride is closed.' using errcode = 'P0001';
  end if;
  if r.depart_at <= now() then
    raise exception 'This ride has already left.' using errcode = 'P0001';
  end if;
  select count(*) into taken from public.ride_split_riders where ride_id = new.ride_id;
  if taken >= r.seats then
    raise exception 'This ride is full.' using errcode = 'P0001';
  end if;
  new.joined_at := now();
  return new;
end;
$$;

drop trigger if exists trg_ride_split_join on public.ride_split_riders;
create trigger trg_ride_split_join
before insert on public.ride_split_riders
for each row execute function public.guard_ride_split_join();

revoke execute on function public.guard_ride_split_post() from public, anon, authenticated;
revoke execute on function public.guard_ride_split_update() from public, anon, authenticated;
revoke execute on function public.guard_ride_split_join() from public, anon, authenticated;

-- RLS
alter table public.ride_splits enable row level security;
alter table public.ride_split_riders enable row level security;

drop policy if exists "ride_splits_select_campus" on public.ride_splits;
create policy "ride_splits_select_campus"
on public.ride_splits for select to authenticated
using (school_id = public.current_school_id());

drop policy if exists "ride_splits_insert_own" on public.ride_splits;
create policy "ride_splits_insert_own"
on public.ride_splits for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "ride_splits_update_own" on public.ride_splits;
create policy "ride_splits_update_own"
on public.ride_splits for update to authenticated
using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "ride_splits_delete_own" on public.ride_splits;
create policy "ride_splits_delete_own"
on public.ride_splits for delete to authenticated
using (auth.uid() = user_id);

drop policy if exists "ride_split_riders_select_campus" on public.ride_split_riders;
create policy "ride_split_riders_select_campus"
on public.ride_split_riders for select to authenticated
using (exists (
  select 1 from public.ride_splits r
   where r.id = ride_id and r.school_id = public.current_school_id()
));

drop policy if exists "ride_split_riders_insert_own" on public.ride_split_riders;
create policy "ride_split_riders_insert_own"
on public.ride_split_riders for insert to authenticated
with check (auth.uid() = user_id);

-- A rider can leave; the poster can remove a rider from their own ride.
drop policy if exists "ride_split_riders_delete_self_or_poster" on public.ride_split_riders;
create policy "ride_split_riders_delete_self_or_poster"
on public.ride_split_riders for delete to authenticated
using (
  auth.uid() = user_id
  or exists (select 1 from public.ride_splits r where r.id = ride_id and r.user_id = auth.uid())
);

grant select, insert, update, delete on public.ride_splits to authenticated;
grant select, insert, delete on public.ride_split_riders to authenticated;
revoke all on public.ride_splits from anon;
revoke all on public.ride_split_riders from anon;

-- Reports can now target a ride.
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('listing', 'user', 'request', 'ride'));
