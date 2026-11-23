-- Smoke test for public trails. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f public_trails_smoke.sql
--
-- Alice shares two trails with her group (Bob is a member). Carol is signed in
-- but in no group. Visitors are signed out (anon).

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'carol@example.com', '{"full_name": "Carol"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ridge Crew');
insert into public.trails (id, name, path) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Loop', 'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Secret Spur', 'SRID=4326;LINESTRING Z (-123.110 47.210 10, -123.111 47.211 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.group_members set status = 'approved' where status = 'pending';
insert into public.notes (trail_id, kind, body, location) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'hazard', 'Wasp nest', 'SRID=4326;POINT Z (-123.100 47.200 10)');
select public.set_trail_status('aaaaaaaa-0000-0000-0000-000000000001', 'caution', 'Wasps by the bridge');

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT 0 rows: Bob (member, not creator) cannot make it public
update public.trails set is_public = true where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning id;

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT Alice makes Ridge Loop public: t
update public.trails set is_public = true where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning is_public;
\echo EXPECT Alice (member) sees Ridge Loop with open_issue_count 1, both trails, viewer_is_member t
select name, open_issue_count, viewer_is_member, is_public from public.trail_overview order by name;

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}', true);
\echo EXPECT Carol (outsider) sees only Ridge Loop, issues and work null, member f, cannot set status, no groups
select name, open_issue_count, last_maintained_on, viewer_is_member, viewer_can_set_status, group_ids from public.trail_overview;
\echo EXPECT Carol sees no notes: 0
select count(*) from public.notes;
\echo EXPECT ERROR: Carol cannot post on a public trail she is not a member of
insert into public.notes (trail_id, kind, body, location) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'general', 'hi', 'SRID=4326;POINT Z (-123.100 47.200 10)');
\echo EXPECT 0 rows: Carol cannot edit it
update public.trails set name = 'Carol Loop' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning id;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
\echo EXPECT visitor sees Ridge Loop: caution, Wasps by the bridge, Alice, Alice, issues null, member f, set-status f
select name, status, status_note, created_by_name, status_changed_by_name, open_issue_count, viewer_is_member, viewer_can_set_status
  from public.trail_overview;
\echo EXPECT visitor sees only Ridge Loop line
select name from public.trails;
\echo EXPECT visitor sees only Alice among profiles
select display_name from public.profiles order by 1;
\echo EXPECT visitor sees 0 notes and 0 trail_groups
select (select count(*) from public.notes) as notes, (select count(*) from public.trail_groups) as trail_groups;
\echo EXPECT ERROR: visitor cannot read groups
select count(*) from public.groups;
\echo EXPECT ERROR: visitor cannot read the activity feed
select count(*) from public.activity_feed;
\echo EXPECT ERROR: visitor cannot change anything
update public.trails set is_public = false;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.trails set is_public = false where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
\echo EXPECT after Alice makes it private again, visitor sees 0 trails and 0 profiles
select (select count(*) from public.trail_overview) as trails, (select count(*) from public.profiles) as profiles;

rollback;
