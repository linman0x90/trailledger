-- Lightweight social features: a community activity feed and "thanks".
--
-- The feed is a view over the existing tables, so there is nothing extra to
-- keep in sync: sharing a trail, posting a note, resolving a hazard, logging
-- maintenance or adding a photo shows up automatically.
-- Apply as supabase_admin.

-------------------------------------------------------------------------------
-- Thanks (one per neighbor per feed item)
-------------------------------------------------------------------------------

create table public.kudos (
  target_kind text not null check (target_kind in ('trail', 'note', 'note_resolved', 'maintenance', 'photo')),
  target_id uuid not null,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (target_kind, target_id, user_id)
);

comment on table public.kudos is 'A neighbor saying thanks for a feed item (shared trail, note, maintenance work, photo).';

alter table public.kudos enable row level security;

create policy "Thanks are public" on public.kudos for select using (true);
create policy "Give thanks as yourself" on public.kudos for insert to authenticated
  with check (user_id = auth.uid());
create policy "Take back your own thanks" on public.kudos for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.kudos from anon, authenticated;
grant select on public.kudos to anon, authenticated;
grant insert, delete on public.kudos to authenticated;

-- Feed ordering.
create index trails_created_idx on public.trails (created_at desc);
create index notes_created_idx on public.notes (created_at desc);
create index notes_resolved_idx on public.notes (resolved_at desc) where resolved_at is not null;
create index maintenance_logs_created_idx on public.maintenance_logs (created_at desc);
create index photos_created_idx on public.photos (created_at desc);

-------------------------------------------------------------------------------
-- Activity feed
-------------------------------------------------------------------------------

create view public.activity_feed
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
    jsonb_build_object('note_kind', n.kind, 'resolved', n.resolved_at is not null)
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

comment on view public.activity_feed is 'Recent community activity, newest first when ordered by created_at desc.';

grant select on public.activity_feed to anon, authenticated;

-- Trail pages show who shared the trail and how many thanks it has.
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
  (select count(*) from public.kudos k where k.target_kind = 'trail' and k.target_id = t.id) as kudos_count
from public.trails t
left join public.profiles pr on pr.id = t.created_by;
