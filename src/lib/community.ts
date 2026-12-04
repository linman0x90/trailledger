import { randomUUID } from 'expo-crypto';

import { PHOTO_BUCKET, SITE_URL } from './config';
import { correctLocalTrail, terrainCorrectedPoints } from './elevation';
import { toLineStringZEwkt, toPointZEwkt, type TrackPoint } from './geo';
import { setTrailGroups } from './groups';
import type { PickedPhoto } from './pick-photos';
import { trackStore } from './recording/store';
import type { Difficulty, LocalTrail } from './recording/types';
import { supabase } from './supabase';

export type FeedKind = 'trail' | 'note' | 'note_resolved' | 'maintenance' | 'photo' | 'status';

export type TrailStatus = 'open' | 'caution' | 'closed';

export const TRAIL_STATUS_LABEL: Record<TrailStatus, string> = { open: 'Open', caution: 'Use caution', closed: 'Closed' };

export type NoteKind = 'general' | 'hazard' | 'blowdown' | 'washout' | 'wildlife' | 'water' | 'viewpoint';

/** Note kinds that count as open trail issues until someone marks them cleared. */
export const ISSUE_KINDS: NoteKind[] = ['hazard', 'blowdown', 'washout'];

export type FeedPhoto = { storage_path: string; width: number | null; height: number | null; url?: string };

/** One row of the activity_feed view. */
export type FeedItem = {
  id: string;
  kind: FeedKind;
  target_id: string;
  trail_id: string | null;
  trail_name: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_avatar_url: string | null;
  created_at: string;
  title: string | null;
  body: string | null;
  details: {
    distance_m?: number;
    elevation_gain_m?: number;
    difficulty?: Difficulty | null;
    note_kind?: NoteKind;
    resolved?: boolean;
    /** Photos attached to a note. */
    photos?: FeedPhoto[];
    work_types?: string[];
    performed_on?: string;
    hours?: number | null;
    crew?: string | null;
    /** A photo item's own file. */
    storage_path?: string;
    width?: number | null;
    height?: number | null;
    /** Signed address of a photo item's file. */
    url?: string;
    /** A status change's new status. */
    status?: TrailStatus;
  };
  kudos_count: number;
  viewer_gave_kudos: boolean;
};

/** A shared trail as shown on its page (trail_overview plus the line). */
export type CommunityTrail = {
  id: string;
  name: string;
  description: string | null;
  difficulty: Difficulty | null;
  status: TrailStatus;
  /** Why it's closed or needs caution, if someone said. */
  status_note: string | null;
  status_changed_at: string | null;
  status_changed_by_name: string | null;
  /** True for its creator, owners of its groups, and moderators. */
  viewer_can_set_status: boolean;
  distance_m: number;
  elevation_gain_m: number;
  elevation_loss_m: number;
  min_elevation_m: number | null;
  max_elevation_m: number | null;
  /** Null once its author has deleted their account (and left the trail for their groups). */
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  recorded_at: string | null;
  /** Null for viewers outside its groups, who can't see the work log or notes. */
  last_maintained_on: string | null;
  open_issue_count: number | null;
  kudos_count: number;
  /** Groups it's shared with (the ones the viewer belongs to, or all of them for its creator). */
  group_ids: string[];
  elevation_source: 'gps' | 'dem';
  /** Anyone with the link can see it, signed in or not (not its notes, photos or work log). */
  is_public: boolean;
  /** In one of its groups (or its creator): can see and add notes, photos and work. */
  viewer_is_member: boolean;
  cover_photo_id: string | null;
  /** The cover photo's file (sign it with signPhotoUrls). */
  cover_photo_path: string | null;
  points: TrackPoint[];
};

/** A note or photo on a trail's map (trail_markers view). */
export type TrailMarker = {
  kind: 'note' | 'photo';
  id: string;
  trail_id: string;
  note_kind: NoteKind | null;
  body: string | null;
  resolved_at: string | null;
  created_at: string;
  created_by: string;
  created_by_name: string | null;
  lon: number;
  lat: number;
  storage_path: string | null;
};

export const FEED_PAGE_SIZE = 30;

/** Photos live in a private bucket; these addresses work for an hour. */
export async function signPhotoUrls(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths)];
  if (!unique.length) return new Map();
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(unique, 3600);
  if (error) throw error;
  const pairs = data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl] as const] : []));
  return new Map(pairs);
}

/** Newest activity on the viewer's group trails first. Pass the oldest created_at seen to load more. */
export async function fetchFeed(options: { trailId?: string; before?: string; limit?: number } = {}) {
  let query = supabase
    .from('activity_feed')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(options.limit ?? FEED_PAGE_SIZE);
  if (options.trailId) query = query.eq('trail_id', options.trailId);
  if (options.before) query = query.lt('created_at', options.before);
  const { data, error } = await query;
  if (error) throw error;
  const items = data as FeedItem[];

  const paths = items.flatMap((i) => [
    ...(i.details.storage_path ? [i.details.storage_path] : []),
    ...(i.details.photos ?? []).map((p) => p.storage_path),
  ]);
  // A photo that can't be signed just doesn't show; the rest of the feed still loads.
  const urls = await signPhotoUrls(paths).catch(() => new Map<string, string>());
  return items.map((i) => ({
    ...i,
    details: {
      ...i.details,
      url: i.details.storage_path ? urls.get(i.details.storage_path) : undefined,
      photos: i.details.photos?.map((p) => ({ ...p, url: urls.get(p.storage_path) })),
    },
  }));
}

/** Says thanks for a feed item, or takes it back. */
export async function setThanks(kind: FeedKind, targetId: string, give: boolean) {
  const { error } = give
    ? await supabase.from('kudos').insert({ target_kind: kind, target_id: targetId })
    : await supabase.from('kudos').delete().match({ target_kind: kind, target_id: targetId });
  // Thanking twice (e.g. a double tap) is fine.
  if (error && error.code !== '23505') throw error;
}

/** Lines of every trail the viewer can see (their own, their groups' and public ones), for the map. */
export async function fetchSharedTrailLines(): Promise<GeoJSON.FeatureCollection<GeoJSON.LineString>> {
  const { data, error } = await supabase
    .from('trails')
    .select(
      'id, name, status, difficulty, distance_m, elevation_gain_m, path, cover:photos!trails_cover_photo_id_fkey(storage_path)',
    );
  if (error) throw error;
  type Row = {
    id: string;
    name: string;
    status: TrailStatus;
    difficulty: Difficulty | null;
    distance_m: number;
    elevation_gain_m: number;
    path: GeoJSON.LineString;
    // One photo (or none); typed loosely by the client, so a list is handled too.
    cover: { storage_path: string } | { storage_path: string }[] | null;
  };
  return {
    type: 'FeatureCollection',
    features: (data as unknown as Row[]).map((t) => ({
      type: 'Feature',
      id: t.id,
      // What the map's trail card shows (see TrailFeatureProps).
      properties: {
        id: t.id,
        name: t.name,
        shared: true,
        status: t.status,
        difficulty: t.difficulty,
        distanceM: t.distance_m,
        gainM: t.elevation_gain_m,
        coverPath: (Array.isArray(t.cover) ? t.cover[0] : t.cover)?.storage_path ?? null,
      },
      geometry: t.path,
    })),
  };
}

export async function fetchCommunityTrail(id: string): Promise<CommunityTrail | null> {
  const [overview, line] = await Promise.all([
    supabase.from('trail_overview').select('*').eq('id', id).maybeSingle(),
    supabase.from('trails').select('path').eq('id', id).maybeSingle(),
  ]);
  if (overview.error) throw overview.error;
  if (line.error) throw line.error;
  if (!overview.data || !line.data) return null;
  const path = (line.data as { path: GeoJSON.LineString }).path;
  return { ...(overview.data as Omit<CommunityTrail, 'points'>), points: pathToPoints(path) };
}

/** Trails shared with a group, newest first. */
export async function fetchGroupTrails(groupId: string): Promise<Omit<CommunityTrail, 'points'>[]> {
  const { data, error } = await supabase
    .from('trail_overview')
    .select('*')
    .contains('group_ids', [groupId])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as Omit<CommunityTrail, 'points'>[];
}

/** Fixes a shared trail's name, difficulty or description (creator or moderator). Keeps this device's copy in step. */
export async function updateCommunityTrail(
  id: string,
  details: { name: string; difficulty: Difficulty | null; description: string | null },
) {
  const { data, error } = await supabase.from('trails').update(details).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Only the person who shared this trail, or a moderator, can edit it.');
  const local = await trackStore.getLocalTrail(id);
  if (local) await trackStore.saveLocalTrail({ ...local, ...details });
}

/** Replaces a shared trail's line with terrain heights (creator or moderator). The server recomputes its stats. */
export async function correctCommunityTrailElevation(trail: Pick<CommunityTrail, 'id' | 'points'>) {
  const points = await terrainCorrectedPoints(trail.points);
  if (!points) throw new Error('Couldn’t load the terrain data. Try again with a better connection.');
  const { data, error } = await supabase
    .from('trails')
    .update({ path: toLineStringZEwkt(points), elevation_source: 'dem' })
    .eq('id', trail.id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Only the person who shared this trail, or a moderator, can correct it.');
}

/** Makes a shared trail public or group-only again (creator or moderator). */
export async function setTrailPublic(id: string, isPublic: boolean) {
  const { data, error } = await supabase.from('trails').update({ is_public: isPublic }).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Only the person who shared this trail, or a moderator, can change who sees it.');
}

/** Whether a shared trail is public, or null if it can't be read (offline, or not visible). */
export async function fetchTrailIsPublic(id: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('trails').select('is_public').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return (data as { is_public: boolean }).is_public;
}

export async function deleteCommunityTrail(id: string) {
  const { error } = await supabase.from('trails').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Uploads a trail recorded on this device and shares it with the given
 * groups. The server copy reuses the local id, so retrying after a dropped
 * connection can't create a duplicate.
 */
export async function shareTrail(original: LocalTrail, groupIds: string[]): Promise<string> {
  // Share terrain heights rather than GPS altitude whenever the terrain data can be reached.
  const trail = original.elevationSource === 'dem' ? original : ((await correctLocalTrail(original)) ?? original);
  const { error } = await supabase.from('trails').insert({
    id: trail.id,
    name: trail.name,
    description: trail.description,
    difficulty: trail.difficulty,
    path: toLineStringZEwkt(trail.points),
    recorded_at: new Date(trail.recordedAt).toISOString(),
    elevation_source: trail.elevationSource ?? 'gps',
  });
  if (error && error.code !== '23505') throw error;
  await setTrailGroups(trail.id, groupIds, []);
  await shareRecordingPhotos(trail);
  await trackStore.saveLocalTrail({ ...trail, syncStatus: 'synced', remoteId: trail.id });
  return trail.id;
}

/**
 * Uploads the photos taken while recording a shared trail and sets its cover.
 * Each photo keeps its local id, so a retry skips the ones already up.
 */
async function shareRecordingPhotos(trail: LocalTrail) {
  const photos = trail.photos ?? [];
  if (!photos.length) return;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Sign in to share photos.');

  for (const photo of photos) {
    const storagePath = `${userId}/${photo.id}.jpg`;
    const bytes = await (await fetch(photo.uri)).arrayBuffer();
    const upload = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });
    // Already uploaded by an earlier try.
    const exists = upload.error && /exists|duplicate/i.test(upload.error.message);
    if (upload.error && !exists) throw upload.error;

    const { error } = await supabase.from('photos').insert({
      id: photo.id,
      storage_path: storagePath,
      trail_id: trail.id,
      from_recording: true,
      location: toPointZEwkt(photo),
      location_source: photo.locationSource,
      taken_at: new Date(photo.takenAt).toISOString(),
      width: photo.width || null,
      height: photo.height || null,
    });
    if (error && error.code !== '23505') throw error;
  }

  const cover = photos.find((p) => p.id === trail.coverPhotoId) ?? photos[0];
  const { error } = await supabase.from('trails').update({ cover_photo_id: cover.id }).eq('id', trail.id);
  if (error) throw error;
}

/** Makes one of a shared trail's photos its cover (creator or moderator). */
export async function setTrailCover(trailId: string, photoId: string) {
  const { data, error } = await supabase
    .from('trails')
    .update({ cover_photo_id: photoId })
    .eq('id', trailId)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Only the person who shared this trail, or a moderator, can change its cover.');
}

/** Web address of a shared trail. Only members of its groups can open it. */
export function trailLink(id: string) {
  return `${SITE_URL}/t/${id}`;
}

export async function fetchTrailMarkers(trailId: string): Promise<TrailMarker[]> {
  const { data, error } = await supabase
    .from('trail_markers')
    .select('*')
    .eq('trail_id', trailId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as TrailMarker[];
}

/** Opens or closes a trail, or marks it use-caution, with an optional reason. */
export async function setTrailStatus(trailId: string, status: TrailStatus, note: string) {
  const { error } = await supabase.rpc('set_trail_status', { trail_id: trailId, new_status: status, note });
  if (error) throw error;
}

/** Marks a hazard, downed tree or washout cleared (or reopens it). */
export async function resolveNote(noteId: string, resolved = true) {
  const { error } = await supabase.rpc('resolve_note', { note_id: noteId, resolved });
  if (error) throw error;
}

export type Spot = { lat: number; lon: number; ele: number | null };

export type NewPost = {
  trailId: string;
  kind: NoteKind;
  /** With text this becomes a note (photos attached); without, each photo is posted on its own. */
  body: string;
  /** The pin on the map. */
  spot: Spot;
  /** True when the pin is the phone's GPS position rather than placed by hand. */
  spotFromDevice: boolean;
  photos: PickedPhoto[];
};

/** Posts a note and/or photos on a trail. */
export async function publishPost(userId: string, post: NewPost) {
  const body = post.body.trim();
  let noteId: string | null = null;
  if (body) {
    noteId = randomUUID();
    const { error } = await supabase.from('notes').insert({
      id: noteId,
      trail_id: post.trailId,
      kind: post.kind,
      body,
      location: toPointZEwkt(post.spot),
    });
    if (error) throw error;
  }

  await uploadTrailPhotos(userId, post.photos, {
    trailId: post.trailId,
    noteId,
    spot: post.spot,
    spotFromDevice: post.spotFromDevice,
  });
}

/**
 * Uploads photos to a trail, optionally attached to a note or a work entry.
 * Photos without their own GPS are placed at `spot`.
 */
export async function uploadTrailPhotos(
  userId: string,
  photos: PickedPhoto[],
  target: { trailId: string; noteId?: string | null; maintenanceLogId?: string | null; spot: Spot; spotFromDevice: boolean },
) {
  for (const photo of photos) {
    const storagePath = `${userId}/${randomUUID()}.jpg`;
    const bytes = await (await fetch(photo.uri)).arrayBuffer();
    const upload = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: false });
    if (upload.error) throw upload.error;

    const { error } = await supabase.from('photos').insert({
      storage_path: storagePath,
      trail_id: target.trailId,
      note_id: target.noteId ?? null,
      maintenance_log_id: target.maintenanceLogId ?? null,
      location: toPointZEwkt(photo.gps ?? target.spot),
      location_source: photo.gps ? 'exif' : target.spotFromDevice ? 'device' : 'manual',
      taken_at: photo.gps?.takenAt ? new Date(photo.gps.takenAt).toISOString() : null,
      width: photo.width || null,
      height: photo.height || null,
    });
    if (error) {
      // Don't leave an orphaned file behind.
      await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
      throw error;
    }
  }
}

/** Server lines carry [lon, lat, elevation]; turn them back into points for the elevation chart. */
export function pathToPoints(path: GeoJSON.LineString): TrackPoint[] {
  return path.coordinates.map(([lon, lat, ele]) => ({ lon, lat, ele: ele ?? null, acc: null, t: 0 }));
}
