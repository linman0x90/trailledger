-- Account deletion (required by the App Store and Google Play for apps with
-- sign-up). The person deletes their own account from the app:
--
--   * Always deleted: their profile, email and sign-in, photos, condition
--     reports and notes, thanks, and group memberships.
--   * Their trails and trail-work entries: deleted too, unless they choose
--     to leave them for their groups. Kept ones lose their author (created_by
--     becomes null) and show as shared by "a neighbor".
--   * Groups they own alone: the longest-standing other member becomes an
--     owner; a group with no other members is deleted.
--
-- Photo files are removed by the app (storage API) before it calls this, since
-- deleting storage rows from SQL would leave the files on disk.
-- Apply as supabase_admin.

-- Authors can now be gone.
alter table public.trails alter column created_by drop not null;
alter table public.maintenance_logs alter column created_by drop not null;
alter table public.trail_groups alter column added_by drop not null;
alter table public.groups alter column created_by drop not null;

create function public.delete_my_account(keep_shared_trails boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  g record;
  heir uuid;
begin
  if me is null then
    raise exception 'Sign in to delete your account.';
  end if;

  -- Groups that would be left without an owner.
  for g in
    select gm.group_id
    from public.group_members gm
    where gm.user_id = me and gm.role = 'owner' and gm.status = 'approved'
      and not exists (
        select 1 from public.group_members o
        where o.group_id = gm.group_id and o.user_id <> me and o.role = 'owner' and o.status = 'approved'
      )
  loop
    select m.user_id into heir
    from public.group_members m
    where m.group_id = g.group_id and m.user_id <> me and m.status = 'approved'
    order by m.approved_at nulls last, m.requested_at
    limit 1;

    if heir is null then
      delete from public.groups where id = g.group_id;
    else
      update public.group_members set role = 'owner' where group_id = g.group_id and user_id = heir;
    end if;
  end loop;

  -- Photos and reports always go (photos attached to their notes go with the notes).
  delete from public.photos where created_by = me;
  delete from public.notes where created_by = me;
  update public.notes set resolved_by = null where resolved_by = me;

  if keep_shared_trails then
    -- Trails still shared with a group stay, without an author. Done before the
    -- memberships go, which would otherwise unshare them (group_members_after_change).
    update public.trails t set created_by = null
    where t.created_by = me and exists (select 1 from public.trail_groups tg where tg.trail_id = t.id);
    update public.maintenance_logs set created_by = null where created_by = me;
  end if;
  -- Everything of theirs that's left: unshared trails (with any work logged on them), or all of it.
  delete from public.trails where created_by = me;
  delete from public.maintenance_logs where created_by = me;

  update public.trail_groups set added_by = null where added_by = me;
  update public.groups set created_by = null where created_by = me;

  -- Profile, memberships, thanks, sessions and identities follow by cascade.
  delete from auth.users where id = me;
end;
$$;

revoke execute on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;

notify pgrst, 'reload schema';
