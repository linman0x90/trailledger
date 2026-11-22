-- Smoke test for the maintenance log. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f maintenance_smoke.sql
--
-- Alice owns a group with a trail; Bob is an approved member; Carol is an outsider.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'carol@example.com', '{"full_name": "Carol"}', 'authenticated', 'authenticated');

set local role authenticated;

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ridge Crew');
insert into public.trails (id, name, path) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Loop',
  'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001');
insert into public.notes (id, trail_id, kind, body, location) values ('bbbbbbbb-0000-0000-0000-000000000001',
  'aaaaaaaa-0000-0000-0000-000000000001', 'blowdown', 'Fir down', 'SRID=4326;POINT Z (-123.101 47.201 20)');

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.group_members set status = 'approved' where user_id = '22222222-2222-2222-2222-222222222222';

-- Bob logs a work day with a photo and clears the downed tree.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.maintenance_logs (id, trail_id, performed_on, work_types, hours, crew, description) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', current_date - 1,
   array['blowdown', 'brushing'], 3.5, 'Bob and Dana', 'Bucked the fir, brushed the upper switchbacks');
insert into public.photos (storage_path, trail_id, maintenance_log_id, location) values
  ('22222222-2222-2222-2222-222222222222/after.jpg', 'aaaaaaaa-0000-0000-0000-000000000001',
   'cccccccc-0000-0000-0000-000000000001', 'SRID=4326;POINT Z (-123.101 47.201 20)');
select public.resolve_note('bbbbbbbb-0000-0000-0000-000000000001');

\echo EXPECT maintenance feed item with 1 photo, 3.5 hours; no separate photo item
select kind, details ->> 'hours' as hours, jsonb_array_length(details -> 'photos') as photos
from public.activity_feed where kind in ('maintenance', 'photo');
\echo EXPECT last maintained yesterday, 0 open issues
select last_maintained_on = current_date - 1 as yesterday, open_issue_count from public.trail_overview;

\echo EXPECT ERROR: work in the future
insert into public.maintenance_logs (trail_id, performed_on) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date + 7);
\echo EXPECT ERROR: unknown work type
insert into public.maintenance_logs (trail_id, performed_on, work_types) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, array['paving']);
\echo EXPECT ERROR: negative hours
insert into public.maintenance_logs (trail_id, performed_on, hours) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, -1);

-- Alice (not a moderator) cannot edit Bob's entry; Carol cannot see or add any.
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT 0 rows: Alice cannot edit the entry Bob logged
update public.maintenance_logs set hours = 99 returning hours;

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}', true);
\echo EXPECT 0 logs visible to Carol
select count(*) from public.maintenance_logs;
\echo EXPECT ERROR: Carol cannot log work on a trail she cannot see
insert into public.maintenance_logs (trail_id, performed_on) values ('aaaaaaaa-0000-0000-0000-000000000001', current_date);

-- Bob can delete his own entry, and its photo row goes with it.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
delete from public.maintenance_logs where id = 'cccccccc-0000-0000-0000-000000000001';
\echo EXPECT 0 photos left
select count(*) from public.photos;

rollback;
