-- Friend groups. Trails are shared with groups, and a trail (with its notes,
-- photos, maintenance log and feed items) is only visible to its creator and
-- the approved members of the groups it is shared with.
--
-- Anyone signed in can see the list of groups and ask to join; a group's
-- owners approve or decline requests. Signed-out visitors see nothing.
-- Apply as supabase_admin.

-------------------------------------------------------------------------------
-- Tables
-------------------------------------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (char_length(description) <= 1000),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

comment on table public.groups is 'A friend group. Trails shared with it are visible to its approved members.';

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  primary key (group_id, user_id)
);

create index group_members_user_idx on public.group_members (user_id);

comment on table public.group_members is 'Join requests (pending) and members (approved). Owners approve requests.';

create table public.trail_groups (
  trail_id uuid not null references public.trails (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  added_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (trail_id, group_id)
);

create index trail_groups_group_idx on public.trail_groups (group_id);

comment on table public.trail_groups is 'Which groups a trail is shared with.';

-------------------------------------------------------------------------------
-- Access helpers (security definer, so policies can use them without
-- recursing through each other's row-level security)
-------------------------------------------------------------------------------

create function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid() and status = 'approved'
  );
$$;

create function public.is_group_owner(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid() and status = 'approved' and role = 'owner'
  );
$$;

create function public.owns_trail(tid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.trails where id = tid and created_by = auth.uid());
$$;

/** The trail's creator, or an approved member of a group it is shared with. */
create function public.can_view_trail(tid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (select 1 from public.trails where id = tid and created_by = auth.uid())
    or exists (
      select 1
      from public.trail_groups tg
      join public.group_members gm on gm.group_id = tg.group_id
      where tg.trail_id = tid and gm.user_id = auth.uid() and gm.status = 'approved'
    )
  );
$$;

create function public.group_member_count(gid uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.group_members where group_id = gid and status = 'approved';
$$;

revoke execute on function public.is_group_member(uuid), public.is_group_owner(uuid), public.owns_trail(uuid),
  public.can_view_trail(uuid), public.group_member_count(uuid) from public, anon;
grant execute on function public.is_group_member(uuid), public.is_group_owner(uuid), public.owns_trail(uuid),
  public.can_view_trail(uuid), public.group_member_count(uuid) to authenticated;

-------------------------------------------------------------------------------
-- Membership rules
-------------------------------------------------------------------------------

-- Whoever creates a group is its first owner.
create function public.groups_add_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.group_members (group_id, user_id, role, status, approved_at, approved_by)
  values (new.id, new.created_by, 'owner', 'approved', now(), new.created_by);
  return new;
end;
$$;

create trigger groups_add_creator
  after insert on public.groups
  for each row execute function public.groups_add_creator();

-- Stamp approvals.
create function public.group_members_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved' and old.status <> 'approved' then
    new.approved_at := now();
    new.approved_by := auth.uid();
  end if;
  -- Only approved members can be owners.
  if new.role = 'owner' and new.status <> 'approved' then
    raise exception 'Approve the request before making them an owner.';
  end if;
  return new;
end;
$$;

create trigger group_members_stamp
  before update on public.group_members
  for each row execute function public.group_members_stamp();

-- A group always keeps at least one owner (unless the whole group is deleted).
-- People who leave or are removed take the trails they shared with them.
create function public.group_members_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.groups where id = old.group_id)
     and not exists (
       select 1 from public.group_members
       where group_id = old.group_id and role = 'owner' and status = 'approved'
     ) then
    raise exception 'A group needs at least one owner. Make someone else an owner first, or delete the group.';
  end if;

  if tg_op = 'DELETE' then
    delete from public.trail_groups tg
    using public.trails t
    where tg.group_id = old.group_id and tg.trail_id = t.id and t.created_by = old.user_id;
  end if;
  return null;
end;
$$;

create trigger group_members_after_change
  after update or delete on public.group_members
  for each row execute function public.group_members_after_change();

revoke execute on function public.groups_add_creator(), public.group_members_after_change()
  from public, anon, authenticated;

-------------------------------------------------------------------------------
-- Row-level security: groups
-------------------------------------------------------------------------------

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.trail_groups enable row level security;

create policy "Signed-in neighbors can see groups" on public.groups for select to authenticated using (true);
create policy "Signed-in neighbors can start groups" on public.groups for insert to authenticated
  with check (created_by = auth.uid());
create policy "Owners can edit their group" on public.groups for update to authenticated
  using (public.is_group_owner(id)) with check (public.is_group_owner(id));
create policy "Owners can delete their group" on public.groups for delete to authenticated
  using (public.is_group_owner(id));

revoke all on public.groups from anon, authenticated;
grant select, delete on public.groups to authenticated;
grant insert (id, name, description) on public.groups to authenticated;
grant update (name, description) on public.groups to authenticated;

-- You see your own membership; members see the other members; owners also see requests.
create policy "See members" on public.group_members for select to authenticated
  using (
    user_id = auth.uid()
    or (status = 'approved' and public.is_group_member(group_id))
    or public.is_group_owner(group_id)
  );
create policy "Ask to join" on public.group_members for insert to authenticated
  with check (user_id = auth.uid() and role = 'member' and status = 'pending');
create policy "Owners approve and promote" on public.group_members for update to authenticated
  using (public.is_group_owner(group_id)) with check (public.is_group_owner(group_id));
create policy "Leave, cancel, or remove as owner" on public.group_members for delete to authenticated
  using (user_id = auth.uid() or public.is_group_owner(group_id));

revoke all on public.group_members from anon, authenticated;
grant select, delete on public.group_members to authenticated;
grant insert (group_id) on public.group_members to authenticated;
grant update (role, status) on public.group_members to authenticated;

create policy "Members and the trail's creator see sharing" on public.trail_groups for select to authenticated
  using (public.is_group_member(group_id) or public.owns_trail(trail_id));
create policy "Share your trail with your groups" on public.trail_groups for insert to authenticated
  with check (added_by = auth.uid() and public.owns_trail(trail_id) and public.is_group_member(group_id));
create policy "Unshare as the trail's creator or a group owner" on public.trail_groups for delete to authenticated
  using (public.owns_trail(trail_id) or public.is_group_owner(group_id));

revoke all on public.trail_groups from anon, authenticated;
grant select, delete on public.trail_groups to authenticated;
grant insert (trail_id, group_id) on public.trail_groups to authenticated;

-------------------------------------------------------------------------------
-- Row-level security: trails and everything on them become group-only
-------------------------------------------------------------------------------

drop policy "Anyone can view" on public.trails;
drop policy "Anyone can view" on public.notes;
drop policy "Anyone can view" on public.photos;
drop policy "Anyone can view" on public.maintenance_logs;
drop policy "Signed-in neighbors can add" on public.notes;
drop policy "Signed-in neighbors can add" on public.photos;
drop policy "Signed-in neighbors can add" on public.maintenance_logs;
drop policy "Owners and moderators can edit" on public.notes;
drop policy "Owners and moderators can edit" on public.photos;
drop policy "Owners and moderators can edit" on public.maintenance_logs;

create policy "Creator and group members can view" on public.trails for select to authenticated
  using (created_by = auth.uid() or public.can_view_trail(id));

do $$
declare
  t text;
begin
  foreach t in array array['notes', 'photos', 'maintenance_logs'] loop
    execute format(
      'create policy "Creator and group members can view" on public.%I for select to authenticated
         using (created_by = auth.uid() or public.can_view_trail(trail_id))', t);
    execute format(
      'create policy "Group members can add" on public.%I for insert to authenticated
         with check (created_by = auth.uid() and public.can_view_trail(trail_id))', t);
    execute format(
      'create policy "Owners and moderators can edit" on public.%I for update to authenticated
         using (created_by = auth.uid() or public.is_moderator())
         with check ((created_by = auth.uid() or public.is_moderator()) and public.can_view_trail(trail_id))', t);
  end loop;
end;
$$;

-- Signed-out visitors no longer see anything.
revoke select on public.trails, public.notes, public.photos, public.maintenance_logs, public.profiles,
  public.kudos, public.trail_overview, public.activity_feed from anon;

drop policy "Thanks are public" on public.kudos;
create policy "Signed-in neighbors see thanks" on public.kudos for select to authenticated using (true);

-- Resolving a hazard needs access to its trail.
create or replace function public.resolve_note(note_id uuid, resolved boolean default true)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notes
  set resolved_at = case when resolved then now() end,
      resolved_by = case when resolved then auth.uid() end
  where id = note_id and auth.uid() is not null and public.can_view_trail(trail_id);
$$;

-------------------------------------------------------------------------------
-- Photos: private bucket; a file is readable when its photo row is.
-------------------------------------------------------------------------------

update storage.buckets set public = false where id = 'trail-photos';

drop policy "Trail photos are public" on storage.objects;
create policy "Read trail photos you can see" on storage.objects for select to authenticated
  using (
    bucket_id = 'trail-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (select 1 from public.photos p where p.storage_path = objects.name)
    )
  );

-------------------------------------------------------------------------------
-- Views
-------------------------------------------------------------------------------

/** Groups with member counts and the viewer's own membership. */
create view public.group_overview
with (security_invoker = true)
as
select
  g.id,
  g.name,
  g.description,
  g.created_by,
  g.created_at,
  public.group_member_count(g.id) as member_count,
  me.role as viewer_role,
  me.status as viewer_status,
  -- Only owners can see requests, so this is 0 for everyone else.
  (select count(*) from public.group_members r where r.group_id = g.id and r.status = 'pending') as pending_count,
  (select count(*) from public.trail_groups tg where tg.group_id = g.id) as trail_count
from public.groups g
left join public.group_members me on me.group_id = g.id and me.user_id = auth.uid();

grant select on public.group_overview to authenticated;

-- Trail pages list the groups a trail is shared with (the ones the viewer can see).
create or replace view public.trail_overview
with (security_invoker = true)
as
select
  t.id,
  t.name,
  t.difficulty,
  t.status,
  t.distance_m,
  t.elevation_gain_m,
  t.elevation_loss_m,
  t.min_elevation_m,
  t.max_elevation_m,
  t.created_by,
  t.created_at,
  t.updated_at,
  (select max(m.performed_on) from public.maintenance_logs m where m.trail_id = t.id) as last_maintained_on,
  (select count(*) from public.notes n
     where n.trail_id = t.id and n.kind in ('hazard', 'blowdown', 'washout') and n.resolved_at is null
  ) as open_issue_count,
  t.description,
  t.recorded_at,
  pr.display_name as created_by_name,
  (select count(*) from public.kudos k where k.target_kind = 'trail' and k.target_id = t.id) as kudos_count,
  coalesce((select array_agg(tg.group_id) from public.trail_groups tg where tg.trail_id = t.id), '{}') as group_ids
from public.trails t
left join public.profiles pr on pr.id = t.created_by;

-- Notes in the feed carry their photos.
create or replace view public.activity_feed
with (security_invoker = true)
as
with items as (
  select
    'trail'::text as kind,
    t.id as target_id,
    t.id as trail_id,
    t.created_by as actor_id,
    t.created_at,
    t.name as title,
    t.description as body,
    jsonb_build_object(
      'distance_m', t.distance_m,
      'elevation_gain_m', t.elevation_gain_m,
      'difficulty', t.difficulty
    ) as details
  from public.trails t

  union all
  select 'note', n.id, n.trail_id, n.created_by, n.created_at, n.kind, n.body,
    jsonb_build_object(
      'note_kind', n.kind,
      'resolved', n.resolved_at is not null,
      'photos', coalesce((
        select jsonb_agg(
          jsonb_build_object('storage_path', p.storage_path, 'width', p.width, 'height', p.height)
          order by p.created_at)
        from public.photos p where p.note_id = n.id
      ), '[]'::jsonb)
    )
  from public.notes n

  union all
  select 'note_resolved', n.id, n.trail_id, n.resolved_by, n.resolved_at, n.kind, n.body,
    jsonb_build_object('note_kind', n.kind)
  from public.notes n
  where n.resolved_at is not null and n.resolved_by is not null

  union all
  select 'maintenance', m.id, m.trail_id, m.created_by, m.created_at, null, m.description,
    jsonb_build_object('work_types', m.work_types, 'performed_on', m.performed_on, 'hours', m.hours, 'crew', m.crew)
  from public.maintenance_logs m

  union all
  select 'photo', p.id, p.trail_id, p.created_by, p.created_at, null, p.caption,
    jsonb_build_object('storage_path', p.storage_path, 'width', p.width, 'height', p.height)
  from public.photos p
  -- Photos attached to a note or maintenance entry appear with that entry instead.
  where p.note_id is null and p.maintenance_log_id is null
)
select
  i.kind || ':' || i.target_id as id,
  i.kind,
  i.target_id,
  i.trail_id,
  tr.name as trail_name,
  i.actor_id,
  pr.display_name as actor_name,
  pr.avatar_url as actor_avatar_url,
  i.created_at,
  i.title,
  i.body,
  i.details,
  (select count(*) from public.kudos k where k.target_kind = i.kind and k.target_id = i.target_id) as kudos_count,
  exists (
    select 1 from public.kudos k
    where k.target_kind = i.kind and k.target_id = i.target_id and k.user_id = auth.uid()
  ) as viewer_gave_kudos
from items i
left join public.trails tr on tr.id = i.trail_id
left join public.profiles pr on pr.id = i.actor_id;

/** Notes and photos on one trail, with their map positions. */
create view public.trail_markers
with (security_invoker = true)
as
select
  'note'::text as kind,
  n.id,
  n.trail_id,
  n.kind as note_kind,
  n.body,
  n.resolved_at,
  n.created_at,
  n.created_by,
  pr.display_name as created_by_name,
  extensions.st_x(n.location) as lon,
  extensions.st_y(n.location) as lat,
  null::text as storage_path
from public.notes n
left join public.profiles pr on pr.id = n.created_by
union all
select
  'photo', p.id, p.trail_id, null, p.caption, null, p.created_at, p.created_by, pr.display_name,
  extensions.st_x(p.location), extensions.st_y(p.location), p.storage_path
from public.photos p
left join public.profiles pr on pr.id = p.created_by;

grant select on public.trail_markers to authenticated;

-- New views get default grants for anon; take them back.
revoke all on public.group_overview, public.trail_markers, public.trail_overview, public.activity_feed from anon;
