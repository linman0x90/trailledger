-- TrailLedger initial schema.
--
-- Everyone (including signed-out visitors) can read trails, notes, photos and
-- maintenance logs. Signed-in neighbors can add them. People can edit or
-- delete what they created; moderators and admins can edit or delete anything.
--
-- Geometry is WGS84 (SRID 4326). Z values are elevation in meters.
-- Apply as supabase_admin (needs to own triggers on auth.users and storage policies).

create extension if not exists postgis with schema extensions;

-------------------------------------------------------------------------------
-- Profiles
-------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  avatar_url text,
  role text not null default 'member' check (role in ('member', 'moderator', 'admin')),
  created_at timestamptz not null default now()
);

comment on table public.profiles is 'Public profile for each signed-in neighbor. Created automatically on sign-up.';

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      nullif(split_part(new.email, '@', 1), ''),
      'Neighbor'
    ), 80),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

/** True when the current user is a moderator or admin. */
create function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator', 'admin')
  );
$$;

-------------------------------------------------------------------------------
-- Shared helpers
-------------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-------------------------------------------------------------------------------
-- Trails
-------------------------------------------------------------------------------

create table public.trails (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 4000),
  difficulty text check (difficulty in ('easy', 'moderate', 'hard')),
  status text not null default 'open' check (status in ('open', 'caution', 'closed')),
  path extensions.geometry(LineStringZ, 4326) not null,
  -- Filled in by trails_compute_stats(); clients never set these.
  distance_m double precision not null default 0,
  elevation_gain_m double precision not null default 0,
  elevation_loss_m double precision not null default 0,
  min_elevation_m double precision,
  max_elevation_m double precision,
  recorded_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trails_path_idx on public.trails using gist (path);

comment on column public.trails.path is 'Trail line, lon/lat/elevation(m). Send as EWKT: SRID=4326;LINESTRING Z (lon lat ele, ...)';

/**
 * Distance from the line on the ellipsoid; climb and descent from the Z values,
 * ignoring wiggles smaller than 3 m so GPS noise does not inflate the totals.
 */
create function public.trails_compute_stats()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  z double precision;
  anchor double precision;
  gain double precision := 0;
  loss double precision := 0;
  threshold constant double precision := 3;
begin
  new.distance_m := extensions.st_length(new.path::extensions.geography);

  for z in
    select extensions.st_z(d.geom)
    from extensions.st_dumppoints(new.path) as d
    order by d.path
  loop
    if anchor is null then
      anchor := z;
    elsif z - anchor >= threshold then
      gain := gain + (z - anchor);
      anchor := z;
    elsif anchor - z >= threshold then
      loss := loss + (anchor - z);
      anchor := z;
    end if;
  end loop;

  new.elevation_gain_m := gain;
  new.elevation_loss_m := loss;
  new.min_elevation_m := extensions.st_zmin(new.path::extensions.box3d);
  new.max_elevation_m := extensions.st_zmax(new.path::extensions.box3d);
  return new;
end;
$$;

create trigger trails_compute_stats
  before insert or update of path on public.trails
  for each row execute function public.trails_compute_stats();

create trigger trails_updated_at
  before update on public.trails
  for each row execute function public.set_updated_at();

-------------------------------------------------------------------------------
-- Maintenance logs
-------------------------------------------------------------------------------

create table public.maintenance_logs (
  id uuid primary key default gen_random_uuid(),
  trail_id uuid not null references public.trails (id) on delete cascade,
  performed_on date not null check (performed_on <= current_date + 1),
  work_types text[] not null default '{}' check (
    work_types <@ array['brushing', 'blowdown', 'tread', 'drainage', 'signage', 'bridge', 'litter', 'other']
  ),
  description text check (char_length(description) <= 4000),
  hours numeric(6, 2) check (hours >= 0),
  crew text check (char_length(crew) <= 200),
  -- Optional spot along the trail the work applies to.
  location extensions.geometry(Point, 4326),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index maintenance_logs_trail_idx on public.maintenance_logs (trail_id, performed_on desc);

create trigger maintenance_logs_updated_at
  before update on public.maintenance_logs
  for each row execute function public.set_updated_at();

-------------------------------------------------------------------------------
-- Notes
-------------------------------------------------------------------------------

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  -- Notes keep their spot on the map even if the trail is removed.
  trail_id uuid references public.trails (id) on delete set null,
  location extensions.geometry(PointZ, 4326) not null,
  kind text not null default 'general' check (
    kind in ('general', 'hazard', 'blowdown', 'washout', 'wildlife', 'water', 'viewpoint')
  ),
  body text not null check (char_length(body) between 1 and 4000),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notes_location_idx on public.notes using gist (location);
create index notes_trail_idx on public.notes (trail_id);

create trigger notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-------------------------------------------------------------------------------
-- Photos (files live in the trail-photos storage bucket)
-------------------------------------------------------------------------------

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  trail_id uuid references public.trails (id) on delete set null,
  note_id uuid references public.notes (id) on delete cascade,
  maintenance_log_id uuid references public.maintenance_logs (id) on delete cascade,
  location extensions.geometry(PointZ, 4326) not null,
  -- Where the location came from: the photo's own EXIF GPS, the phone's GPS at
  -- upload time, or placed by hand on the map.
  location_source text not null default 'device' check (location_source in ('exif', 'device', 'manual')),
  taken_at timestamptz,
  caption text check (char_length(caption) <= 500),
  width integer check (width > 0),
  height integer check (height > 0),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  -- Uploads go under the uploader's own folder: <user id>/<file>.
  constraint photos_storage_path_owner check (split_part(storage_path, '/', 1) = created_by::text)
);

create index photos_location_idx on public.photos using gist (location);
create index photos_trail_idx on public.photos (trail_id);
create index photos_note_idx on public.photos (note_id);

-------------------------------------------------------------------------------
-- Trail overview (list screen): trail + last maintained + open hazard count
-------------------------------------------------------------------------------

create view public.trail_overview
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
  ) as open_issue_count
from public.trails t;

-------------------------------------------------------------------------------
-- Row-level security
-------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.trails enable row level security;
alter table public.maintenance_logs enable row level security;
alter table public.notes enable row level security;
alter table public.photos enable row level security;

-- Profiles: public names; people may rename themselves but never change their role.
create policy "Profiles are public" on public.profiles for select using (true);
create policy "Update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "Moderators update profiles" on public.profiles for update to authenticated
  using (public.is_moderator()) with check (public.is_moderator());

revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

-- Content tables share the same rules.
do $$
declare
  t text;
begin
  foreach t in array array['trails', 'maintenance_logs', 'notes', 'photos'] loop
    execute format('create policy "Anyone can view" on public.%I for select using (true)', t);
    execute format(
      'create policy "Signed-in neighbors can add" on public.%I for insert to authenticated
         with check (created_by = auth.uid())', t);
    execute format(
      'create policy "Owners and moderators can edit" on public.%I for update to authenticated
         using (created_by = auth.uid() or public.is_moderator())
         with check (created_by = auth.uid() or public.is_moderator())', t);
    execute format(
      'create policy "Owners and moderators can delete" on public.%I for delete to authenticated
         using (created_by = auth.uid() or public.is_moderator())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to anon', t);
  end loop;
end;
$$;

-- Anyone signed in may mark a hazard resolved (e.g. "tree cleared"), so allow
-- updating just the resolution columns on any note.
create function public.resolve_note(note_id uuid, resolved boolean default true)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notes
  set resolved_at = case when resolved then now() end,
      resolved_by = case when resolved then auth.uid() end
  where id = note_id and auth.uid() is not null;
$$;

revoke execute on function public.resolve_note(uuid, boolean) from public, anon;
grant execute on function public.resolve_note(uuid, boolean) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant select on public.trail_overview to anon, authenticated;

-------------------------------------------------------------------------------
-- Storage: trail-photos bucket
-------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trail-photos', 'trail-photos', true, 15728640, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

create policy "Trail photos are public" on storage.objects for select
  using (bucket_id = 'trail-photos');

create policy "Upload photos to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'trail-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Delete own photos or moderate" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trail-photos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_moderator())
  );
