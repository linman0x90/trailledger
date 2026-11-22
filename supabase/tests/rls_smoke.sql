-- Smoke test for the schema and row-level security. Runs everything inside a
-- transaction that is rolled back. Run as supabase_admin with psql:
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f rls_smoke.sql
-- Lines starting with "EXPECT" say what the next statement should do.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice Hiker"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{}', 'authenticated', 'authenticated');

\echo EXPECT two profiles: "Alice Hiker" and "bob", both members
select display_name, role from public.profiles order by display_name;

-- Act as Alice.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

\echo EXPECT insert ok; ~540 m, gain 30 (10->20 is 10, ->40 is 20; the 2 m dip is ignored), loss 5
insert into public.trails (id, name, difficulty, path) values (
  'aaaaaaaa-0000-0000-0000-000000000001', 'Test Loop', 'easy',
  'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20, -123.102 47.202 18, -123.103 47.203 40, -123.104 47.204 35)'
) returning round(distance_m) as distance_m, elevation_gain_m, elevation_loss_m, min_elevation_m, max_elevation_m;

\echo EXPECT ERROR: cannot create a trail as someone else
insert into public.trails (name, path, created_by) values (
  'Spoofed', 'SRID=4326;LINESTRING Z (-123.1 47.2 0, -123.2 47.3 0)', '22222222-2222-2222-2222-222222222222');

\echo EXPECT ERROR: cannot promote yourself to admin
update public.profiles set role = 'admin' where id = auth.uid();

\echo EXPECT 1 row: can rename yourself
update public.profiles set display_name = 'Alice H.' where id = auth.uid() returning display_name;

insert into public.notes (id, trail_id, kind, body, location) values (
  'bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
  'blowdown', 'Big fir down across the trail', 'SRID=4326;POINT Z (-123.101 47.201 20)');
insert into public.maintenance_logs (trail_id, performed_on, work_types, hours) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date - 30, array['brushing'], 2);

\echo EXPECT ERROR: unknown work type
insert into public.maintenance_logs (trail_id, performed_on, work_types) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, array['paving']);

\echo EXPECT ERROR: photo stored outside your own folder
insert into public.photos (storage_path, location) values
  ('22222222-2222-2222-2222-222222222222/x.jpg', 'SRID=4326;POINT Z (-123.1 47.2 10)');

\echo EXPECT ok: photo in own folder
insert into public.photos (storage_path, location, location_source) values
  ('11111111-1111-1111-1111-111111111111/x.jpg', 'SRID=4326;POINT Z (-123.1 47.2 10)', 'exif') returning location_source;

-- Act as Bob.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);

\echo EXPECT 0 rows: Bob cannot edit the trail Alice made
update public.trails set name = 'Bob was here' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning name;

\echo EXPECT 0 rows: Bob cannot delete the note Alice made
delete from public.notes where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning id;

\echo EXPECT overview shows 1 open issue and last maintained 30 days ago
select name, round(distance_m) as m, last_maintained_on = current_date - 30 as maintained_30d_ago, open_issue_count
from public.trail_overview;

\echo EXPECT Bob can resolve the blowdown, then 0 open issues
select public.resolve_note('bbbbbbbb-0000-0000-0000-000000000001');
select open_issue_count from public.trail_overview;

-- Promote Bob to moderator (as the admin role), then retry.
reset role;
update public.profiles set role = 'moderator' where id = '22222222-2222-2222-2222-222222222222';
set local role authenticated;

\echo EXPECT 1 row: moderator can edit any trail
update public.trails set status = 'caution' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning status;

-- Signed-out visitor.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);

\echo EXPECT anon can read: 1 trail, 1 note, 1 photo
select (select count(*) from public.trails) trails, (select count(*) from public.notes) notes, (select count(*) from public.photos) photos;

\echo EXPECT ERROR: anon cannot add notes
insert into public.notes (kind, body, location) values ('general', 'hi', 'SRID=4326;POINT Z (-123.1 47.2 0)');

rollback;
