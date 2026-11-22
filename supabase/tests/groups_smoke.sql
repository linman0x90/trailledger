-- Smoke test for friend groups and group-only trails. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f groups_smoke.sql
--
-- Alice owns "Ridge Crew". Bob asks to join and is approved. Carol asks but is
-- never approved. Dave never asks.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'carol@example.com', '{"full_name": "Carol"}', 'authenticated', 'authenticated'),
  ('44444444-4444-4444-4444-444444444444', 'dave@example.com', '{"full_name": "Dave"}', 'authenticated', 'authenticated');

set local role authenticated;

-- Alice: group + trail shared with it.
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ridge Crew');
insert into public.trails (id, name, path) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Loop',
  'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001');
insert into public.notes (id, trail_id, kind, body, location) values ('bbbbbbbb-0000-0000-0000-000000000001',
  'aaaaaaaa-0000-0000-0000-000000000001', 'hazard', 'Wasp nest', 'SRID=4326;POINT Z (-123.101 47.201 20)');
\echo EXPECT Alice is owner/approved, 1 member
select name, viewer_role, viewer_status, member_count, trail_count from public.group_overview;

-- Bob and Carol ask to join.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
\echo EXPECT ERROR: cannot join as an approved owner directly
insert into public.group_members (group_id, role, status) values ('99999999-0000-0000-0000-000000000001', 'owner', 'approved');
\echo EXPECT 0 trails, 0 feed rows while pending
select (select count(*) from public.trails) as trails, (select count(*) from public.activity_feed) as feed;
\echo EXPECT 0 rows: pending member cannot approve themselves
update public.group_members set status = 'approved' where user_id = auth.uid() returning user_id;

select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');

-- Alice approves Bob only.
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT pending_count 2
select pending_count from public.group_overview;
update public.group_members set status = 'approved' where user_id = '22222222-2222-2222-2222-222222222222';
\echo EXPECT Bob approved_by Alice
select user_id, status, approved_by = auth.uid() as by_alice from public.group_members where user_id = '22222222-2222-2222-2222-222222222222';
\echo EXPECT ERROR: last owner cannot leave
delete from public.group_members where user_id = auth.uid();

-- Bob (approved) sees the trail, its note, and the feed; can add a note; cannot share the trail Alice made elsewhere.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT 1 trail, 1 note, feed has trail + note, group_ids has Ridge Crew
select (select count(*) from public.trails) as trails, (select count(*) from public.notes) as notes,
  (select string_agg(kind, ',' order by kind) from public.activity_feed) as feed,
  (select group_ids from public.trail_overview) as group_ids;
\echo EXPECT Bob sees 2 approved members, not the request from Carol
select count(*) from public.group_members;
insert into public.notes (trail_id, kind, body, location) values ('aaaaaaaa-0000-0000-0000-000000000001',
  'blowdown', 'Tree down', 'SRID=4326;POINT Z (-123.100 47.200 10)') returning kind;
\echo EXPECT ERROR: Bob cannot share the trail Alice made
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000002', 'Bob Club');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000002');
\echo EXPECT 2 markers
select count(*) from public.trail_markers;
\echo EXPECT 0 rows: Bob cannot rename Ridge Crew
update public.groups set name = 'Mine' where id = '99999999-0000-0000-0000-000000000001' returning name;
-- Bob's own trail in Ridge Crew, so we can check it leaves with him.
insert into public.trails (id, name, path) values ('aaaaaaaa-0000-0000-0000-000000000002', 'Bob Path',
  'SRID=4326;LINESTRING Z (-123.200 47.200 10, -123.201 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000002', '99999999-0000-0000-0000-000000000001');

-- Carol (pending) and Dave (outsider) see nothing.
select set_config('request.jwt.claims', '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}', true);
\echo EXPECT Carol: 0 trails, 0 notes, 0 feed, 0 markers, 1 membership row (her own)
select (select count(*) from public.trails) as trails, (select count(*) from public.notes) as notes,
  (select count(*) from public.activity_feed) as feed, (select count(*) from public.trail_markers) as markers,
  (select count(*) from public.group_members) as memberships;
\echo EXPECT ERROR: Carol cannot add a note to a trail she cannot see
insert into public.notes (trail_id, body, location) values ('aaaaaaaa-0000-0000-0000-000000000001',
  'hi', 'SRID=4326;POINT Z (-123.100 47.200 10)');
select public.resolve_note('bbbbbbbb-0000-0000-0000-000000000001');

select set_config('request.jwt.claims', '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}', true);
\echo EXPECT Dave sees both groups listed, member counts 2 and 1, no role
select name, member_count, viewer_role from public.group_overview order by name;

-- Alice: Carol's resolve did nothing; Alice sees Bob's trail; promote Bob, then leave.
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
\echo EXPECT wasp nest still unresolved; Alice sees 2 trails
select (select resolved_at is null from public.notes where id = 'bbbbbbbb-0000-0000-0000-000000000001') as unresolved,
  (select count(*) from public.trails) as trails;
\echo EXPECT ERROR: cannot make a pending member an owner
update public.group_members set role = 'owner' where user_id = '33333333-3333-3333-3333-333333333333';
update public.group_members set role = 'owner' where user_id = '22222222-2222-2222-2222-222222222222';
delete from public.group_members where user_id = auth.uid();
\echo EXPECT Alice left: sees only her own trail; Ridge Loop no longer in the group
select (select count(*) from public.trails) as trails, (select count(*) from public.trail_groups) as shares;

-- Bob removes himself? He is the last owner now.
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT 0 trails besides his own (the Alice trail left with her)
select name from public.trails;
\echo EXPECT group delete works (cascade past the last-owner rule)
delete from public.groups where id = '99999999-0000-0000-0000-000000000001' returning name;

reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
\echo EXPECT ERROR: anon cannot read trails
select count(*) from public.trails;
\echo EXPECT ERROR: anon cannot read the feed
select count(*) from public.activity_feed;

reset role;
\echo EXPECT bucket private
select public from storage.buckets where id = 'trail-photos';

rollback;
