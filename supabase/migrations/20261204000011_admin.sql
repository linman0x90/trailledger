-- Site admin.
--
--   * The first person to sign up becomes the site's admin (and, on a site
--     that already has people but no admin, the longest-standing one does).
--   * Admins set anyone's role (member, moderator, admin) and delete
--     accounts. The site always keeps at least one admin.
--   * Admins run every group as if they owned it (approve, promote, remove,
--     rename, delete).
--   * Admins see every trail and photo in the admin screen, make trails
--     public or not, and delete trails and photos. This goes through the
--     admin_* functions below; the rest of the app (map, feed) still shows an
--     admin only the trails of their own groups.
--
-- Photo files are removed by the app (storage API) with the paths these
-- functions return, since deleting storage rows from SQL leaves the files.
-- Apply as supabase_admin.

-------------------------------------------------------------------------------
-- Who's an admin
-------------------------------------------------------------------------------

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- The first sign-up is the admin.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two people signing up at once can't both be first.
  perform pg_advisory_xact_lock(hashtext('trailledger.first_admin'));
  insert into public.profiles (id, display_name, avatar_url, role)
  values (
    new.id,
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Neighbor'
    ), 80),
    new.raw_user_meta_data ->> 'avatar_url',
    case when exists (select 1 from public.profiles) then 'member' else 'admin' end
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- A site that already has people: the first of them.
update public.profiles set role = 'admin'
where id = (
    select p.id from public.profiles p join auth.users u on u.id = p.id
    order by u.created_at limit 1
  )
  and not exists (select 1 from public.profiles where role = 'admin');

-- Never left without an admin.
create function public.profiles_keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin')
     and not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
    raise exception 'TrailLedger needs at least one site admin. Make someone else an admin first.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger profiles_keep_an_admin
  before update of role or delete on public.profiles
  for each row execute function public.profiles_keep_an_admin();

revoke execute on function public.profiles_keep_an_admin() from public, anon, authenticated;

/** Raises unless the caller is a site admin. */
create function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only a site admin can do this.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.require_admin() from public, anon;
grant execute on function public.require_admin() to authenticated;

-------------------------------------------------------------------------------
-- People and roles
-------------------------------------------------------------------------------

create function public.admin_users()
returns table (
  id uuid,
  email text,
  display_name text,
  avatar_url text,
  role text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  trail_count bigint,
  photo_count bigint,
  group_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    p.id,
    u.email::text,
    p.display_name,
    p.avatar_url,
    p.role,
    u.created_at,
    u.last_sign_in_at,
    (select count(*) from public.trails t where t.created_by = p.id),
    (select count(*) from public.photos ph where ph.created_by = p.id),
    (select count(*) from public.group_members gm where gm.user_id = p.id and gm.status = 'approved')
  from public.profiles p
  join auth.users u on u.id = p.id
  order by u.created_at;
end;
$$;

create function public.admin_set_role(target uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if new_role not in ('member', 'moderator', 'admin') then
    raise exception 'Unknown role: %', new_role;
  end if;
  update public.profiles set role = new_role where id = target;
  if not found then
    raise exception 'That person no longer has an account.';
  end if;
end;
$$;

-- The body of delete_my_account, for any account. Internal only.
create function public.delete_account_of(target uuid, keep_shared_trails boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  heir uuid;
begin
  -- Groups that would be left without an owner.
  for g in
    select gm.group_id
    from public.group_members gm
    where gm.user_id = target and gm.role = 'owner' and gm.status = 'approved'
      and not exists (
        select 1 from public.group_members o
        where o.group_id = gm.group_id and o.user_id <> target and o.role = 'owner' and o.status = 'approved'
      )
  loop
    select m.user_id into heir
    from public.group_members m
    where m.group_id = g.group_id and m.user_id <> target and m.status = 'approved'
    order by m.approved_at nulls last, m.requested_at
    limit 1;

    if heir is null then
      delete from public.groups where id = g.group_id;
    else
      update public.group_members set role = 'owner' where group_id = g.group_id and user_id = heir;
    end if;
  end loop;

  -- Photos and reports always go (photos attached to their notes go with the notes).
  delete from public.photos where created_by = target;
  delete from public.notes where created_by = target;
  update public.notes set resolved_by = null where resolved_by = target;

  if keep_shared_trails then
    -- Trails still shared with a group stay, without an author. Done before the
    -- memberships go, which would otherwise unshare them (group_members_after_change).
    update public.trails t set created_by = null
    where t.created_by = target and exists (select 1 from public.trail_groups tg where tg.trail_id = t.id);
    update public.maintenance_logs set created_by = null where created_by = target;
  end if;
  -- Everything of theirs that's left: unshared trails (with any work logged on them), or all of it.
  delete from public.trails where created_by = target;
  delete from public.maintenance_logs where created_by = target;

  update public.trail_groups set added_by = null where added_by = target;
  update public.groups set created_by = null where created_by = target;

  -- Profile, memberships, thanks, sessions and identities follow by cascade.
  delete from auth.users where id = target;
end;
$$;

revoke execute on function public.delete_account_of(uuid, boolean) from public, anon, authenticated;

create or replace function public.delete_my_account(keep_shared_trails boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your account.';
  end if;
  perform public.delete_account_of(auth.uid(), keep_shared_trails);
end;
$$;

create function public.admin_delete_user(target uuid, keep_shared_trails boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if target = auth.uid() then
    raise exception 'Delete your own account from the Account page.';
  end if;
  perform public.delete_account_of(target, keep_shared_trails);
end;
$$;

-------------------------------------------------------------------------------
-- Groups: admins can do what owners do
-------------------------------------------------------------------------------

create or replace function public.is_group_owner(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid() and status = 'approved' and role = 'owner'
  );
$$;

-------------------------------------------------------------------------------
-- Trails
-------------------------------------------------------------------------------

create function public.admin_trails()
returns table (
  id uuid,
  name text,
  status text,
  is_public boolean,
  distance_m double precision,
  created_by uuid,
  created_by_name text,
  created_at timestamptz,
  group_names text[],
  photo_count bigint,
  cover_path text,
  -- The admin can open its page (one of their groups, theirs, or public).
  viewer_can_open boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    t.id,
    t.name,
    t.status,
    t.is_public,
    t.distance_m::double precision,
    t.created_by,
    pr.display_name,
    t.created_at,
    coalesce((
      select array_agg(g.name order by g.name)
      from public.trail_groups tg join public.groups g on g.id = tg.group_id
      where tg.trail_id = t.id
    ), '{}'),
    (select count(*) from public.photos ph where ph.trail_id = t.id),
    (select ph.storage_path from public.photos ph where ph.id = t.cover_photo_id),
    t.is_public or public.can_view_trail(t.id)
  from public.trails t
  left join public.profiles pr on pr.id = t.created_by
  order by t.created_at desc;
end;
$$;

create function public.admin_set_trail_public(trail_id uuid, make_public boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  update public.trails set is_public = make_public where id = trail_id;
  if not found then
    raise exception 'That trail no longer exists.';
  end if;
end;
$$;

/** Deletes a trail with its notes, photos and work log. Returns the photo files to remove. */
create function public.admin_delete_trail(trail_id uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  tid uuid := trail_id;
  paths text[];
begin
  perform public.require_admin();
  select coalesce(array_agg(ph.storage_path), '{}') into paths
  from public.photos ph
  where ph.trail_id = tid
     or ph.note_id in (select n.id from public.notes n where n.trail_id = tid)
     or ph.maintenance_log_id in (select m.id from public.maintenance_logs m where m.trail_id = tid);

  update public.trails set cover_photo_id = null where id = tid;
  -- Photos and notes would otherwise outlive the trail (their trail_id is set null).
  delete from public.photos ph where ph.storage_path = any (paths);
  delete from public.notes n where n.trail_id = tid;
  delete from public.trails t where t.id = tid;
  if not found then
    raise exception 'That trail no longer exists.';
  end if;
  return query select unnest(paths);
end;
$$;

-------------------------------------------------------------------------------
-- Photos
-------------------------------------------------------------------------------

create function public.admin_photos(before timestamptz default null, max_rows integer default 60)
returns table (
  id uuid,
  storage_path text,
  caption text,
  trail_id uuid,
  trail_name text,
  is_cover boolean,
  attached_to text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    ph.id,
    ph.storage_path,
    ph.caption,
    coalesce(ph.trail_id, n.trail_id, m.trail_id),
    t.name,
    t.cover_photo_id is not distinct from ph.id and t.id is not null,
    case
      when ph.note_id is not null then 'report'
      when ph.maintenance_log_id is not null then 'trail work'
      when ph.from_recording then 'recording'
      else 'photo'
    end,
    ph.created_by,
    pr.display_name,
    ph.created_at
  from public.photos ph
  left join public.notes n on n.id = ph.note_id
  left join public.maintenance_logs m on m.id = ph.maintenance_log_id
  left join public.trails t on t.id = coalesce(ph.trail_id, n.trail_id, m.trail_id)
  left join public.profiles pr on pr.id = ph.created_by
  where before is null or ph.created_at < before
  order by ph.created_at desc
  limit least(greatest(max_rows, 1), 200);
end;
$$;

/** Deletes a photo. Returns its file to remove. */
create function public.admin_delete_photo(photo_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  path text;
begin
  perform public.require_admin();
  delete from public.photos where id = photo_id returning storage_path into path;
  if path is null then
    raise exception 'That photo no longer exists.';
  end if;
  return path;
end;
$$;

-- Admins read (to show and sign) every photo file; deleting was already allowed
-- ("Delete own photos or moderate").
create policy "Admins read all trail photos" on storage.objects for select to authenticated
  using (bucket_id = 'trail-photos' and public.is_admin());

-------------------------------------------------------------------------------
-- Grants
-------------------------------------------------------------------------------

revoke execute on function
  public.admin_users(),
  public.admin_set_role(uuid, text),
  public.admin_delete_user(uuid, boolean),
  public.admin_trails(),
  public.admin_set_trail_public(uuid, boolean),
  public.admin_delete_trail(uuid),
  public.admin_photos(timestamptz, integer),
  public.admin_delete_photo(uuid)
from public, anon;

grant execute on function
  public.admin_users(),
  public.admin_set_role(uuid, text),
  public.admin_delete_user(uuid, boolean),
  public.admin_trails(),
  public.admin_set_trail_public(uuid, boolean),
  public.admin_delete_trail(uuid),
  public.admin_photos(timestamptz, integer),
  public.admin_delete_photo(uuid)
to authenticated;

notify pgrst, 'reload schema';
