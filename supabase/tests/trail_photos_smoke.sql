-- Smoke test for recording photos and trail covers. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f trail_photos_smoke.sql
--
-- Alice shares Ridge Loop with two photos taken while recording and makes one
-- its cover. Bob (not in a group with her) and a signed-out visitor look at it,
-- before and after she makes it public.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.trails (id, name, path) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Loop', 'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Home Spur', 'SRID=4326;LINESTRING Z (-123.110 47.210 10, -123.111 47.211 20)');
insert into public.photos (id, trail_id, storage_path, location, from_recording) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111/view.jpg', 'SRID=4326;POINT Z (-123.100 47.200 10)', true),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111/bridge.jpg', 'SRID=4326;POINT Z (-123.101 47.201 20)', true),
  ('cccccccc-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002',
   '11111111-1111-1111-1111-111111111111/spur.jpg', 'SRID=4326;POINT Z (-123.110 47.210 10)', false);

\echo EXPECT ERROR: a photo from another trail cannot be the cover
update public.trails set cover_photo_id = 'cccccccc-0000-0000-0000-000000000003'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo EXPECT UPDATE 1: the bridge photo becomes the cover
update public.trails set cover_photo_id = 'cccccccc-0000-0000-0000-000000000002'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';

\echo EXPECT the feed shows Ridge Loop with both photos, the bridge first, and only the Home Spur photo on its own
select kind, title, details->'photos' photos, details->>'storage_path' photo from public.activity_feed order by kind, title;
\echo EXPECT Alice sees the cover path on the overview
select name, cover_photo_path from public.trail_overview order by name;

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT UPDATE 0: Bob cannot change the cover
update public.trails set cover_photo_id = null where id = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo EXPECT Bob sees no trails and no photos while it is group-only: 0 0
select (select count(*) from public.trail_overview), (select count(*) from public.photos);

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.trails set is_public = true where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT public now: Bob sees Ridge Loop with its cover, and only the cover photo row
select name, cover_photo_path from public.trail_overview;
select storage_path from public.photos;
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
\echo EXPECT visitor sees Ridge Loop with its cover, and only the cover photo row
select name, cover_photo_path from public.trail_overview;
select storage_path from public.photos;
\echo EXPECT visitor can read the cover file record but not the others: storage policy check
select count(*) filter (where p.storage_path like '%bridge.jpg') cover, count(*) filter (where p.storage_path not like '%bridge.jpg') others
  from public.photos p;
reset role;

\echo EXPECT deleting the cover photo clears it: null
delete from public.photos where id = 'cccccccc-0000-0000-0000-000000000002';
select cover_photo_id from public.trails where id = 'aaaaaaaa-0000-0000-0000-000000000001';

rollback;
