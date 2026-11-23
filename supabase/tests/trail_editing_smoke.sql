-- Smoke test for trail editing. Rolled back at the end.
--   psql -v ON_ERROR_STOP=0 -v ON_ERROR_ROLLBACK=on -f trail_editing_smoke.sql
--
-- Alice shared a trail with her group; Bob is a member.

begin;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}', 'authenticated', 'authenticated');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
insert into public.groups (id, name) values ('99999999-0000-0000-0000-000000000001', 'Ridge Crew');
insert into public.trails (id, name, path) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Ridge Lop',
  'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 20)');
insert into public.trail_groups (trail_id, group_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
insert into public.group_members (group_id) values ('99999999-0000-0000-0000-000000000001');
select set_config('request.jwt.claims', '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}', true);
update public.group_members set status = 'approved' where status = 'pending';

\echo EXPECT Alice renames and describes her trail
update public.trails set name = 'Ridge Loop', description = 'Steep at the top', difficulty = 'hard'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning name, difficulty;
\echo EXPECT Alice replaces the line; climb recomputed to 90
update public.trails set path = 'SRID=4326;LINESTRING Z (-123.100 47.200 10, -123.101 47.201 100)'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning elevation_gain_m;
\echo EXPECT ERROR: status only through set_trail_status
update public.trails set status = 'closed' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo EXPECT ERROR: stats are computed, not set
update public.trails set elevation_gain_m = 9999 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo EXPECT ERROR: cannot hand the trail to someone else
update public.trails set created_by = '22222222-2222-2222-2222-222222222222' where id = 'aaaaaaaa-0000-0000-0000-000000000001';

select set_config('request.jwt.claims', '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}', true);
\echo EXPECT 0 rows: Bob (member, not the creator) cannot edit
update public.trails set name = 'Bob Loop' where id = 'aaaaaaaa-0000-0000-0000-000000000001' returning name;
\echo EXPECT Bob sees Ridge Loop / hard
select name, difficulty from public.trails;

rollback;
