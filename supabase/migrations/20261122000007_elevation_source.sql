-- Elevation correction: shared trails record whether their heights came from
-- the phone's GPS or from USGS terrain data. The app corrects GPS heights
-- before sharing when it can; trails shared with GPS heights can be corrected
-- later by their creator (which replaces the line, so stats are recomputed).
-- Apply as supabase_admin.

alter table public.trails
  add column elevation_source text not null default 'gps' check (elevation_source in ('gps', 'dem'));

comment on column public.trails.elevation_source is
  'gps = phone altitude (rough); dem = USGS 3DEP terrain heights sampled along the line.';

grant update (elevation_source) on public.trails to authenticated;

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
  public.can_set_trail_status(t.id) as viewer_can_set_status,
  t.elevation_source
from public.trails t
left join public.profiles pr on pr.id = t.created_by
left join public.profiles sc on sc.id = t.status_changed_by;

revoke all on public.trail_overview from anon;
