-- Smoke test for trail status changes. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f trail_status_smoke.sql
--
-- Alice owns "Ridge Crew". Bob and Dana are members; Bob shared "Bob Path"
-- with the group. Carol is not in the group.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'carol@example.com', '{"full_name": "Carol"}', 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', 'dana@example.com', '{"full_name": "Dana"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ridge Crew');

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.group_members set status = 'approved' where status = 'pending';

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.trails (id, name, path) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Bob Path',
  'SRID=4326;LINESTRING Z (-123.200 47.200 10, -123.201 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001');

\echo EXPECT Bob (creator) can set status: t
select viewer_can_set_status from public.trail_overview;
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000002', 'caution', '  Wasp nest at mile 1  ');

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT Alice (group owner) can set status: t
select viewer_can_set_status from public.trail_overview;
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000002', 'closed', 'Bridge out');
\echo EXPECT closed, note "Bridge out", changed by Alice
select status, status_note, status_changed_by_name from public.trail_overview;
\echo EXPECT ERROR: not a valid status
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000002', 'flooded');

select set_config('request.jwt.claims', '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}', true);
\echo EXPECT Dana (member, not owner) cannot: f, then ERROR
select viewer_can_set_status from public.trail_overview;
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000002', 'open');
\echo EXPECT status feed item by Alice saying closed, and Dana can thank it
select kind, actor_name, title, body from public.activity_feed where kind = 'status';
insert into public.kudos (target_kind, target_id) values ('status', 'aaaaaaaa-0000-0000-0000-000000000002') returning target_kind;

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}', true);
\echo EXPECT ERROR: Carol (outsider) cannot
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000002', 'open');

reset role;
\echo EXPECT still closed / Bridge out
select status, status_note from public.trails;

rollback;
