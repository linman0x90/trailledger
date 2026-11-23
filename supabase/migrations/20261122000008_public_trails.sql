-- Public trails: the person who shared a trail (or a moderator) can mark it
-- public, so anyone with the link can see it, signed in or not.
--
-- Public shows the trail itself: its line, details, stats, status and who
-- shared it. Notes, photos, trail work and which groups it's in stay with its
-- groups, because neighbors posted those for their group. Posting stays
-- members-only too (can_view_trail is unchanged; it means "member").
-- Apply as supabase_admin.

alter table public.trails add column is_public boolean not null default false;
comment on column public.trails.is_public is 'Anyone, signed in or not, can see the trail (not its notes, photos or work log).';
create index trails_public_idx on public.trails (id) where is_public;

grant update (is_public) on public.trails to authenticated;

create policy "Anyone can view public trails" on public.trails for select to anon, authenticated
  using (is_public);

-------------------------------------------------------------------------------
-- Profiles: signed-in neighbors still see everyone; visitors only see the
-- people named on a public trail (who shared it, who last changed its status).
-------------------------------------------------------------------------------

drop policy "Profiles are public" on public.profiles;
create policy "Signed-in neighbors see profiles" on public.profiles for select to authenticated using (true);
create policy "Visitors see people named on public trails" on public.profiles for select to anon
  using (exists (
    select 1 from public.trails t
    where t.is_public and (t.created_by = profiles.id or t.status_changed_by = profiles.id)
  ));

-------------------------------------------------------------------------------
-- trail_overview, now readable by visitors.
--
-- It is a security-invoker view, so visitors need SELECT on every table it
-- reads. Only trails have a visitor policy; on the others row-level security
-- returns nothing to anon, which is what we want.
-------------------------------------------------------------------------------

grant select on public.trails to anon;
grant select (id, display_name, avatar_url) on public.profiles to anon;
grant select on public.notes, public.maintenance_logs, public.kudos, public.trail_groups to anon;
grant execute on function public.can_view_trail(uuid), public.can_set_trail_status(uuid) to anon;

-- Same columns as before, plus is_public and viewer_is_member at the end.
-- Issue counts and the last work date are null for non-members (they can't see
-- the notes or work log, so a 0 or "never" would be misleading).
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
  public.can_view_trail(t.id) as viewer_is_member
from public.trails t
left join public.profiles pr on pr.id = t.created_by
left join public.profiles sc on sc.id = t.status_changed_by;

grant select on public.trail_overview to anon, authenticated;

notify pgrst, 'reload schema';
