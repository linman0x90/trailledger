import { toLineStringZEwkt, type TrackPoint } from './geo';
import { PHOTO_BUCKET, SITE_URL } from './config';
import { trackStore } from './recording/store';
import type { Difficulty, LocalTrail } from './recording/types';
import { supabase } from './supabase';

export type FeedKind = 'trail' | 'note' | 'note_resolved' | 'maintenance' | 'photo';

export type NoteKind = 'general' | 'hazard' | 'blowdown' | 'washout' | 'wildlife' | 'water' | 'viewpoint';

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
    work_types?: string[];
    performed_on?: string;
    hours?: number | null;
    crew?: string | null;
    storage_path?: string;
    width?: number | null;
    height?: number | null;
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
  status: 'open' | 'caution' | 'closed';
  distance_m: number;
  elevation_gain_m: number;
  elevation_loss_m: number;
  min_elevation_m: number | null;
  max_elevation_m: number | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  recorded_at: string | null;
  last_maintained_on: string | null;
  open_issue_count: number;
  kudos_count: number;
  points: TrackPoint[];
};

export const FEED_PAGE_SIZE = 30;

/** Newest community activity first. Pass the oldest created_at seen to load more. */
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
  return data as FeedItem[];
}

/** Says thanks for a feed item, or takes it back. */
export async function setThanks(kind: FeedKind, targetId: string, give: boolean) {
  const { error } = give
    ? await supabase.from('kudos').insert({ target_kind: kind, target_id: targetId })
    : await supabase.from('kudos').delete().match({ target_kind: kind, target_id: targetId });
  // Thanking twice (e.g. a double tap) is fine.
  if (error && error.code !== '23505') throw error;
}

/** Every shared trail's line, for the map. */
export async function fetchSharedTrailLines(): Promise<GeoJSON.FeatureCollection<GeoJSON.LineString>> {
  const { data, error } = await supabase.from('trails').select('id, name, path');
  if (error) throw error;
  return {
    type: 'FeatureCollection',
    features: (data as { id: string; name: string; path: GeoJSON.LineString }[]).map((t) => ({
      type: 'Feature',
      id: t.id,
      properties: { id: t.id, name: t.name, shared: true },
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

export async function deleteCommunityTrail(id: string) {
  const { error } = await supabase.from('trails').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Publishes a trail recorded on this device. The server copy reuses the local
 * id, so retrying after a dropped connection can't create a duplicate.
 */
export async function shareTrail(trail: LocalTrail): Promise<string> {
  const { error } = await supabase.from('trails').insert({
    id: trail.id,
    name: trail.name,
    description: trail.description,
    difficulty: trail.difficulty,
    path: toLineStringZEwkt(trail.points),
    recorded_at: new Date(trail.recordedAt).toISOString(),
  });
  if (error && error.code !== '23505') throw error;
  await trackStore.saveLocalTrail({ ...trail, syncStatus: 'synced', remoteId: trail.id });
  return trail.id;
}

/** Public web address of a shared trail; opens for anyone, no app or sign-in needed. */
export function trailLink(id: string) {
  return `${SITE_URL}/t/${id}`;
}

export function photoUrl(storagePath: string) {
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(storagePath).data.publicUrl;
}

/** Server lines carry [lon, lat, elevation]; turn them back into points for the elevation chart. */
export function pathToPoints(path: GeoJSON.LineString): TrackPoint[] {
  return path.coordinates.map(([lon, lat, ele]) => ({ lon, lat, ele: ele ?? null, acc: null, t: 0 }));
}
