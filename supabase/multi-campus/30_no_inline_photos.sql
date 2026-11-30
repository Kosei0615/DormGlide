-- 30: Listing photos must be links, never base64 text inside the row.
--
-- Why: two old listings stored their photo as base64 in images/main_image
-- (7.8 MB in total). The app fetches the whole products table on every load,
-- so those two rows alone pushed Supabase egress to 11.67 GB of the 5.5 GB
-- free limit (Oct 2026). On 2026-11-30 both photos were moved to
-- listing-photos/legacy/ and the rows now hold URLs. This makes the database
-- reject any future inline photo (for example from the offline fallback in
-- js/utils/photos.js).

alter table public.products
  drop constraint if exists products_no_inline_photos;

alter table public.products
  add constraint products_no_inline_photos check (
    coalesce(main_image, '') !~* '^\s*data:'
    and coalesce(array_to_string(images, chr(10)), '') !~* '(^|\n)\s*data:'
  );
