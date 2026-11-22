-- Trail status (open / use caution / closed) that the right people can change.
--
-- The trail's creator, owners of any group it's shared with, and moderators
-- who can see it may change the status and leave a short reason. The latest
-- change shows in the activity feed.
-- Apply as supabase_admin.

alter table public.trails
  add column status_note text check (char_length(status_note) <= 280),
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references public.profiles (id) on delete set null;

create index trails_status_changed_idx on public.trails (status_changed_at desc) where status_changed_at is not null;

create function public.can_set_trail_status(tid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_trail(tid) and (
    public.owns_trail(tid)
    or public.is_moderator()
    or exists (
      select 1 from public.trail_groups tg
      where tg.trail_id = tid and public.is_group_owner(tg.group_id)
    )
  );
$$;

create function public.set_trail_status(trail_id uuid, new_status text, note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_set_trail_status(trail_id) then
    raise exception 'Only the person who shared this trail, an owner of one of its groups, or a moderator can change its status.'
      using errcode = '42501';
  end if;
  update public.trails t
  set status = new_status,
      status_note = nullif(btrim(note), ''),
      status_changed_at = now(),
      status_changed_by = auth.uid()
  where t.id = trail_id;
end;
$$;

revoke execute on function public.can_set_trail_status(uuid), public.set_trail_status(uuid, text, text) from public, anon;
grant execute on function public.can_set_trail_status(uuid), public.set_trail_status(uuid, text, text) to authenticated;

-- Status changes can be thanked like any other feed item.
alter table public.kudos drop constraint kudos_target_kind_check;
alter table public.kudos add constraint kudos_target_kind_check
  check (target_kind in ('trail', 'note', 'note_resolved', 'maintenance', 'photo', 'status'));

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
  coalesce((select array_agg(tg.group_id) from public.trail_groups tg where tg.trail_id = t.id), '{}') as group_ids,
  t.status_note,
  t.status_changed_at,
  sc.display_name as status_changed_by_name,
  public.can_set_trail_status(t.id) as viewer_can_set_status
from public.trails t
left join public.profiles pr on pr.id = t.created_by
left join public.profiles sc on sc.id = t.status_changed_by;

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
  -- Only the latest status change per trail is kept, so only it appears.
  select 'status', t.id, t.id, t.status_changed_by, t.status_changed_at, t.status, t.status_note,
    jsonb_build_object('status', t.status)
  from public.trails t
  where t.status_changed_at is not null and t.status_changed_by is not null

  union all
  select 'maintenance', m.id, m.trail_id, m.created_by, m.created_at, null, m.description,
    jsonb_build_object(
      'work_types', m.work_types,
      'performed_on', m.performed_on,
      'hours', m.hours,
      'crew', m.crew,
      'photos', coalesce((
        select jsonb_agg(
          jsonb_build_object('storage_path', p.storage_path, 'width', p.width, 'height', p.height)
          order by p.created_at)
        from public.photos p where p.maintenance_log_id = m.id
      ), '[]'::jsonb)
    )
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

revoke all on public.trail_overview, public.activity_feed from anon;
