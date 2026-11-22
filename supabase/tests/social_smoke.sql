-- Smoke test for the activity feed and thanks. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f social_smoke.sql

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice Hiker"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob Walker"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);

insert into public.trails (id, name, path, created_at) values (
  'aaaaaaaa-0000-0000-0000-000000000001', 'Test Loop',
  'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)', now() - interval '3 hours');
insert into public.notes (id, trail_id, kind, body, location, created_at) values (
  'bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
  'blowdown', 'Fir down at the creek', 'SRID=4326;POINT Z (-123.101 47.201 20)', now() - interval '2 hours');

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.maintenance_logs (trail_id, performed_on, work_types, hours, created_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, array['blowdown'], 1.5, now() - interval '1 hour');
select public.resolve_note('bbbbbbbb-0000-0000-0000-000000000001');

\echo EXPECT ok: Bob thanks Alice for the trail
insert into public.kudos (target_kind, target_id) values ('trail', 'aaaaaaaa-0000-0000-0000-000000000001') returning target_kind;

\echo EXPECT ERROR: duplicate thanks
insert into public.kudos (target_kind, target_id) values ('trail', 'aaaaaaaa-0000-0000-0000-000000000001');

\echo EXPECT ERROR: cannot thank on behalf of Alice
insert into public.kudos (target_kind, target_id, user_id) values
  ('note', 'bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111');

\echo EXPECT feed newest first: note_resolved (Bob), maintenance (Bob), note (Alice), trail (Alice, 1 thanks, viewer_gave_kudos true)
select kind, actor_name, trail_name, kudos_count, viewer_gave_kudos
from public.activity_feed order by created_at desc;

\echo EXPECT overview: shared by Alice Hiker, 1 thanks
select name, created_by_name, kudos_count, open_issue_count from public.trail_overview;

-- Alice cannot remove thanks given by Bob.
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT 0 rows: Alice cannot delete thanks given by Bob
delete from public.kudos returning user_id;

-- Signed-out visitors see the feed but cannot thank.
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
\echo EXPECT 4 rows, viewer_gave_kudos all false
select count(*) as rows, bool_or(viewer_gave_kudos) as any_given from public.activity_feed;
\echo EXPECT ERROR: anon cannot thank
insert into public.kudos (target_kind, target_id, user_id) values
  ('trail', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111');

rollback;
