-- Photos taken while recording a trail, and a cover photo for each trail.
--
-- Photos added during a recording are uploaded with the trail when it's shared
-- (from_recording), and show with the "shared a trail" activity rather than as
-- separate posts. One trail photo can be its cover: the thumbnail on the map's
-- trail card and the trail page. Whoever can see a trail can see its cover,
-- including signed-out visitors to a public trail (its other photos stay with
-- its groups).
-- Apply as supabase_admin.

alter table public.photos add column from_recording boolean not null default false;
comment on column public.photos.from_recording is 'Taken while recording the trail; shown with the trail, not as its own activity.';

alter table public.trails add column cover_photo_id uuid references public.photos (id) on delete set null;
comment on column public.trails.cover_photo_id is 'The trail photo shown as its thumbnail.';

-- Same people as the rest of the trail's details: its creator and moderators.
grant update (cover_photo_id) on public.trails to authenticated;

-- The cover has to be one of the trail's own photos.
create function public.check_trail_cover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cover_photo_id is not null and not exists (
    select 1 from public.photos p where p.id = new.cover_photo_id and p.trail_id = new.id
  ) then
    raise exception 'The cover has to be one of this trail''s photos.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger trails_check_cover
  before insert or update of cover_photo_id on public.trails
  for each row execute function public.check_trail_cover();

-------------------------------------------------------------------------------
-- Covers are visible wherever their trail is.
-------------------------------------------------------------------------------

create policy "Anyone can view the covers of trails they can see" on public.photos
  for select to anon, authenticated
  using (exists (select 1 from public.trails t where t.cover_photo_id = photos.id));

grant select on public.photos to anon;

-- Signed-in neighbors already read any file whose photo row they can see.
create policy "Visitors read the covers of public trails" on storage.objects for select to anon
  using (
    bucket_id = 'trail-photos'
    and exists (select 1 from public.photos p where p.storage_path = objects.name)
  );

-------------------------------------------------------------------------------
-- trail_overview: same columns, plus the cover at the end.
-------------------------------------------------------------------------------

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
  case when public.can_view_trail(t.id) then
    (select max(m.performed_on) from public.maintenance_logs m where m.trail_id = t.id)
  end as last_maintained_on,
  case when public.can_view_trail(t.id) then
    (select count(*) from public.notes n
       where n.trail_id = t.id and n.kind in ('hazard', 'blowdown', 'washout') and n.resolved_at is null)
  end as open_issue_count,
  t.description,
  t.recorded_at,
  pr.display_name as created_by_name,
  (select count(*) from public.kudos k where k.target_kind = 'trail' and k.target_id = t.id) as kudos_count,
  coalesce((select array_agg(tg.group_id) from public.trail_groups tg where tg.trail_id = t.id), '{}') as group_ids,
  t.status_note,
  t.status_changed_at,
  sc.display_name as status_changed_by_name,
  public.can_set_trail_status(t.id) as viewer_can_set_status,
  t.elevation_source,
  t.is_public,
  public.can_view_trail(t.id) as viewer_is_member,
  t.cover_photo_id,
  cv.storage_path as cover_photo_path
from public.trails t
left join public.profiles pr on pr.id = t.created_by
left join public.profiles sc on sc.id = t.status_changed_by
left join public.photos cv on cv.id = t.cover_photo_id;

-------------------------------------------------------------------------------
-- activity_feed: recording photos go with their trail.
-------------------------------------------------------------------------------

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
      'difficulty', t.difficulty,
      -- Photos taken while recording it, cover first.
      'photos', coalesce((
        select jsonb_agg(
          jsonb_build_object('storage_path', p.storage_path, 'width', p.width, 'height', p.height)
          order by p.id is distinct from t.cover_photo_id, p.taken_at nulls last, p.created_at)
        from public.photos p where p.trail_id = t.id and p.from_recording
      ), '[]'::jsonb)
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
  -- Photos attached to a note or maintenance entry, or taken while recording the
  -- trail, appear with that entry instead.
  where p.note_id is null and p.maintenance_log_id is null and not p.from_recording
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


notify pgrst, 'reload schema';
