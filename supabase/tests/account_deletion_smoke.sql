-- Smoke test for account deletion. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f account_deletion_smoke.sql
--
-- Alice owns Ridge Crew (Bob is a member) and Solo Club (just her). She shares
-- Ridge Loop with Ridge Crew and keeps Home Spur unshared. Both of them log work
-- on Ridge Loop; Alice posts a hazard with a photo and clears Bob's note.
-- Alice then deletes her account twice: once keeping her shared trails, once not.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values
  ('99999999-0000-0000-0000-000000000001', 'Ridge Crew'),
  ('99999999-0000-0000-0000-000000000002', 'Solo Club');
insert into public.trails (id, name, path) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Loop', 'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Home Spur', 'SRID=4326;LINESTRING Z (-123.110 47.210 10, -123.111 47.211 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.group_members set status = 'approved' where status = 'pending';

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.maintenance_logs (trail_id, performed_on, description) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, 'Bob brushed the lower loop');
insert into public.notes (id, trail_id, kind, body, location) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'blowdown', 'Bob: tree down',
   'SRID=4326;POINT Z (-123.100 47.200 10)');
insert into public.kudos (target_kind, target_id) values ('trail', 'aaaaaaaa-0000-0000-0000-000000000001');

select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.maintenance_logs (trail_id, performed_on, description) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_date, 'Alice cut the blowdown');
insert into public.notes (id, trail_id, kind, body, location) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'hazard', 'Alice: wasps',
   'SRID=4326;POINT Z (-123.100 47.200 10)');
insert into public.photos (trail_id, note_id, storage_path, location) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002',
   '11111111-1111-1111-1111-111111111111/wasps.jpg', 'SRID=4326;POINT Z (-123.100 47.200 10)');
select public.resolve_note('bbbbbbbb-0000-0000-0000-000000000001');
insert into public.kudos (target_kind, target_id) values ('note', 'bbbbbbbb-0000-0000-0000-000000000001');

reset role;
\echo EXPECT before: 2 trails, 2 work logs, 2 notes, 1 photo, 2 groups, 2 kudos
select (select count(*) from public.trails) trails, (select count(*) from public.maintenance_logs) work,
  (select count(*) from public.notes) notes, (select count(*) from public.photos) photos,
  (select count(*) from public.groups) groups, (select count(*) from public.kudos) kudos;

savepoint before_delete;

-------------------------------------------------------------------------------
\echo
\echo === Case 1: Alice deletes her account, keeping her shared trails ===
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select public.delete_my_account(keep_shared_trails => true);
reset role;

\echo EXPECT Alice gone from auth.users and profiles: 0 0
select (select count(*) from auth.users where id = '11111111-1111-1111-1111-111111111111'),
  (select count(*) from public.profiles where id = '11111111-1111-1111-1111-111111111111');
\echo EXPECT Ridge Loop kept with no author, still shared with Ridge Crew; Home Spur gone
select name, created_by, (select count(*) from public.trail_groups tg where tg.trail_id = t.id) groups from public.trails t;
\echo EXPECT both work logs kept: Alice's with no author, Bob's with Bob
select description, created_by from public.maintenance_logs order by description;
\echo EXPECT only the note by Bob left, no longer marked cleared by Alice; 0 photos
select body, resolved_by, (select count(*) from public.photos) photos from public.notes;
\echo EXPECT Ridge Crew kept with Bob as owner, no creator; Solo Club deleted
select g.name, g.created_by, m.user_id, m.role from public.groups g join public.group_members m on m.group_id = g.id;
\echo EXPECT only the thanks from Bob left: 1
select count(*) from public.kudos;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT Bob still sees Ridge Loop, shared by nobody named, and can set its status as owner: t
select name, created_by_name, viewer_is_member, viewer_can_set_status from public.trail_overview;
reset role;

rollback to savepoint before_delete;

-------------------------------------------------------------------------------
\echo
\echo === Case 2: Alice deletes her account and everything she shared ===
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
select public.delete_my_account();
reset role;

\echo EXPECT no trails, no work logs (Bob's went with the trail), Bob's note left without a trail
select (select count(*) from public.trails) trails, (select count(*) from public.maintenance_logs) work,
  (select string_agg(body || ' / trail ' || coalesce(trail_id::text, 'none'), ', ') from public.notes) notes;
\echo EXPECT Ridge Crew kept with Bob as owner
select g.name, m.role from public.groups g join public.group_members m on m.group_id = g.id;

rollback to savepoint before_delete;

-------------------------------------------------------------------------------
\echo
\echo === Who can call it ===
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
\echo EXPECT ERROR: signed-out visitors cannot
select public.delete_my_account();
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
\echo EXPECT ERROR: Sign in to delete your account.
select public.delete_my_account();
reset role;

rollback;
