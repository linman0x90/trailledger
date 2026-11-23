-- Trail editing: the person who shared a trail (or a moderator) can fix its
-- name, description and difficulty, and replace its line (used to correct
-- elevations). Everything else on a trail is set by the server: status goes
-- through set_trail_status(), stats through trails_compute_stats().
-- Apply as supabase_admin.

-- Row access is unchanged: the "Owners and moderators can edit" policy.
revoke update on public.trails from authenticated;
grant update (name, description, difficulty, path) on public.trails to authenticated;
