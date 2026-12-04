-- Smoke test for the site admin. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f admin_smoke.sql
--
-- On an empty site Ann signs up first and becomes admin; Ben and Cat are
-- members. Ben shares a trail with photos in his group. Ann manages people,
-- the group, the trail and its photos; Cat (a member) can't.

begin;

-- Pretend the site is empty (just for this transaction): drop every profile
-- without cascading (replica mode skips foreign keys and triggers).
set local session_replication_role = replica;
delete from public.profiles;
set local session_replication_role = origin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'ann@example.com', '{"full_name": "Ann"}', 'authenticated', 'authenticated');
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('b0000000-0000-0000-0000-00000000000b', 'ben@example.com', '{"full_name": "Ben"}', 'authenticated', 'authenticated'),
  ('c0000000-0000-0000-0000-00000000000c', 'cat@example.com', '{"full_name": "Cat"}', 'authenticated', 'authenticated');

\echo EXPECT Ann admin, Ben member, Cat member
select display_name, role from public.profiles order by display_name;

-- Ben's group and trail, with a recording photo (the cover) and a report with a photo.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "b0000000-0000-0000-0000-00000000000b", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ben Crew');
insert into public.trails (id, name, path) values
  ('aaaaaaaa-0000-0000-0000-0000000000b1', 'Ben Ridge', 'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values ('aaaaaaaa-0000-0000-0000-0000000000b1', '99999999-0000-0000-0000-000000000001');
insert into public.photos (id, trail_id, storage_path, location, from_recording) values
  ('cccccccc-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b1',
   'b0000000-0000-0000-0000-00000000000b/cover.jpg', 'SRID=4326;POINT Z (-123.100 47.200 10)', true);
update public.trails set cover_photo_id = 'cccccccc-0000-0000-0000-0000000000b1' where id = 'aaaaaaaa-0000-0000-0000-0000000000b1';
insert into public.notes (id, trail_id, kind, body, location) values
  ('dddddddd-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'hazard', 'Tree down',
   'SRID=4326;POINT Z (-123.100 47.200 10)');
insert into public.photos (id, note_id, trail_id, storage_path, location) values
  ('cccccccc-0000-0000-0000-0000000000b2', 'dddddddd-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b1',
   'b0000000-0000-0000-0000-00000000000b/tree.jpg', 'SRID=4326;POINT Z (-123.100 47.200 10)');
-- Cat asks to join.
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-00000000000c", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');

\echo EXPECT ERROR (x4): Cat is not an admin
select count(*) from public.admin_users();
select public.admin_set_role('c0000000-0000-0000-0000-00000000000c', 'admin');
select count(*) from public.admin_trails();
select public.admin_delete_photo('cccccccc-0000-0000-0000-0000000000b1');
\echo EXPECT ERROR: Cat cannot make herself admin directly (role is not updatable)
update public.profiles set role = 'admin' where id = 'c0000000-0000-0000-0000-00000000000c';
\echo EXPECT UPDATE 0: Cat cannot approve herself
update public.group_members set status = 'approved' where user_id = 'c0000000-0000-0000-0000-00000000000c';

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
\echo EXPECT Ann sees 3 people with emails and counts: Ann 0 0 0, Ben 1 2 1, Cat 0 0 0
select display_name, email, role, trail_count, photo_count, group_count from public.admin_users();
\echo EXPECT Ben Ridge: group-only, Ben Crew, 2 photos, cover path, Ann cannot open it (f)
select name, is_public, created_by_name, group_names, photo_count, cover_path, viewer_can_open from public.admin_trails();
\echo EXPECT 2 photos: tree (report), cover (recording, is cover)
select storage_path, attached_to, is_cover, trail_name, created_by_name from public.admin_photos() order by storage_path;

\echo EXPECT ERROR: Ann cannot demote herself as the only admin
select public.admin_set_role('a0000000-0000-0000-0000-00000000000a', 'member');
\echo EXPECT Ben becomes moderator, then Cat admin, then Ann can step down to member
select public.admin_set_role('b0000000-0000-0000-0000-00000000000b', 'moderator');
select public.admin_set_role('c0000000-0000-0000-0000-00000000000c', 'admin');
select public.admin_set_role('a0000000-0000-0000-0000-00000000000a', 'member');
select display_name, role from public.profiles order by display_name;
\echo EXPECT ERROR: Ann is no longer admin
select count(*) from public.admin_users();

-- Back to Ann as admin.
select set_config('request.jwt.claims', '{"sub": "c0000000-0000-0000-0000-00000000000c", "role": "authenticated"}', true);
select public.admin_set_role('a0000000-0000-0000-0000-00000000000a', 'admin');
select public.admin_set_role('c0000000-0000-0000-0000-00000000000c', 'member');
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);

\echo EXPECT ERROR: unknown role
select public.admin_set_role('b0000000-0000-0000-0000-00000000000b', 'king');

\echo EXPECT Ann runs Ben Crew like an owner: sees the request from Cat, approves her (UPDATE 1), renames it (UPDATE 1)
select gm.status, p.display_name from public.group_members gm join public.profiles p on p.id = gm.user_id
  where gm.group_id = '99999999-0000-0000-0000-000000000001' order by p.display_name;
update public.group_members set status = 'approved'
  where group_id = '99999999-0000-0000-0000-000000000001' and user_id = 'c0000000-0000-0000-0000-00000000000c';
update public.groups set name = 'Ridge Crew' where id = '99999999-0000-0000-0000-000000000001';

\echo EXPECT make public, then admin_trails shows it public and openable: t t
select public.admin_set_trail_public('aaaaaaaa-0000-0000-0000-0000000000b1', true);
select is_public, viewer_can_open from public.admin_trails();

\echo EXPECT delete the report photo: returns its path; trail keeps 1 photo and its cover
select public.admin_delete_photo('cccccccc-0000-0000-0000-0000000000b2');
select photo_count, cover_path from public.admin_trails();

\echo EXPECT delete the trail: returns the cover path; then no trails, photos or notes left
select * from public.admin_delete_trail('aaaaaaaa-0000-0000-0000-0000000000b1');
reset role;
select (select count(*) from public.trails), (select count(*) from public.photos), (select count(*) from public.notes);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
\echo EXPECT ERROR: Ann cannot delete her own account here
select public.admin_delete_user('a0000000-0000-0000-0000-00000000000a');
\echo EXPECT Ben deleted: Ridge Crew passes to Cat as owner; 2 people left
select public.admin_delete_user('b0000000-0000-0000-0000-00000000000b');
select display_name from public.profiles order by display_name;
reset role;
select g.name, p.display_name, gm.role from public.group_members gm
  join public.groups g on g.id = gm.group_id join public.profiles p on p.id = gm.user_id;

\echo EXPECT ERROR: the only admin cannot delete her account
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-0000-0000-00000000000a", "role": "authenticated"}', true);
select public.delete_my_account(false);
reset role;

rollback;
