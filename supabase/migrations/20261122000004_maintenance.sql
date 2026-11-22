-- Maintenance log: feed entries for trail work carry their before/after photos,
-- and a trail's work history is quick to read newest-first.
-- Apply as supabase_admin.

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

-- Photos attached to a work entry.
create index photos_maintenance_idx on public.photos (maintenance_log_id) where maintenance_log_id is not null;
