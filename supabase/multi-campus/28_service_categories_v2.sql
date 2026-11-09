-- 28: One category list for service listings and the request board. Idempotent.
-- Run AFTER 27_drop_hair_beauty_category.sql.
--
-- Why:
-- 1) Migration 16 added 'Rides & errands' to products_service_category_check
--    but not to service_requests_category_check, so the app offered a request
--    category the database rejected ("Could not post your request").
-- 2) The founder replaced 'Rides & errands' with the Ride split board
--    (migration 29): students share an Uber/Lyft/taxi instead of driving each
--    other for pay. So the category leaves both lists.
-- 3) 'Hair & beauty' leaves the request board too (housing policy, see 27).
--
-- Both constraints now match js/utils/glyde.js SERVICE_CATEGORIES exactly.
-- No row used either removed category when this was written.

update public.products set service_category = 'Other'
 where service_category in ('Rides & errands', 'Hair & beauty');
update public.service_requests set category = 'Other'
 where category in ('Rides & errands', 'Hair & beauty');

alter table public.products drop constraint if exists products_service_category_check;
alter table public.products add constraint products_service_category_check
  check (service_category is null or service_category = any (array[
    'Tutoring & academic help', 'Tech help', 'Photography & video', 'Moving & carrying help',
    'Pet sitting & dog walking', 'Fitness & sports coaching', 'Music lessons', 'Other'
  ]::text[]));

alter table public.service_requests drop constraint if exists service_requests_category_check;
alter table public.service_requests add constraint service_requests_category_check
  check (category = any (array[
    'Tutoring & academic help', 'Tech help', 'Photography & video', 'Moving & carrying help',
    'Pet sitting & dog walking', 'Fitness & sports coaching', 'Music lessons', 'Other'
  ]::text[]));
