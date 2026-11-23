import { useSyncExternalStore } from 'react';

import type { CommunityTrail, TrailMarker } from './community';
import { boundsOf } from './geo';
import { kv } from './kv';
import { buildOfflineStyle, OFFLINE_MAX_ZOOM, saveOfflineStyle } from './map-style';
import { deleteAreaData, downloadArea, offlineSupported, type AreaFiles } from './offline-download';
import { regionAreaId, regionLabel, type County } from './region';
import { countTiles, padBounds, type Bounds } from './tiles';

export { offlineSupported };

/** A map area saved for use with no signal. */
export type OfflineArea = AreaFiles & {
  id: string;
  name: string;
  kind: 'trail' | 'region';
  trailId?: string;
  savedAt: string;
  status: 'saving' | 'complete' | 'partial' | 'failed';
  tileCount: number;
  bytes: number;
  error?: string;
  /** Copy of the trail page's data, so it opens offline too. */
  trail?: CommunityTrail;
  markers?: TrailMarker[];
};

const AREAS_KEY = 'trailledger.offlineAreas.v1';
/** Keeps one download from filling a phone (roughly 300 MB). */
export const MAX_TILES = 8000;
/** Rough average across vector and elevation tiles, for size estimates. */
const AVG_TILE_BYTES = 40_000;
/** Map around a trail that's saved with it. */
const TRAIL_PADDING_M = 2500;

// --- A tiny store, so every screen sees the same list and download progress. ---

type State = { areas: OfflineArea[]; progress: Record<string, number> };
let state: State = { areas: [], progress: {} };
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function load() {
  loaded ??= kv.get<OfflineArea[]>(AREAS_KEY).then((areas) => {
    // A download interrupted by closing the app is left partial.
    setState({ areas: (areas ?? []).map((a) => (a.status === 'saving' ? { ...a, status: 'partial' } : a)) });
  });
  return loaded;
}

async function persist(areas: OfflineArea[]) {
  setState({ areas });
  await kv.set(AREAS_KEY, areas);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
}

/** Saved areas and the progress (0–1) of any download under way. */
export function useOfflineAreas(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export async function listOfflineAreas() {
  await load();
  return state.areas;
}

/** The saved copy of a trail page, if its map was saved offline. */
export async function offlineTrail(trailId: string) {
  await load();
  const area = state.areas.find((a) => a.trailId === trailId && a.trail);
  return area ? { trail: area.trail!, markers: area.markers ?? [], savedAt: area.savedAt } : null;
}

export const trailAreaId = (trailId: string) => `trail:${trailId}`;
export function estimateTrailArea(trail: Pick<CommunityTrail, 'points'>) {
  const bounds = padBounds(boundsOf(trail.points)!, TRAIL_PADDING_M);
  return estimate(bounds, 8, OFFLINE_MAX_ZOOM);
}

export function estimateRegionArea(county: County) {
  return estimate(county.bounds as Bounds, 7, 12);
}

function estimate(bounds: Bounds, minZoom: number, maxZoom: number) {
  // Two tile sets (basemap and elevation) per square.
  const tiles = countTiles(bounds, minZoom, maxZoom) * 2;
  return { bounds, minZoom, maxZoom, tiles, bytes: tiles * AVG_TILE_BYTES };
}

/**
 * Saves the map around a trail for offline use. For a shared trail, pass its
 * page data too so the trail page opens offline (trails only on this device
 * are already stored here).
 */
export function saveTrailOffline(
  trail: { id: string; name: string; points: CommunityTrail['points'] },
  snapshot?: { trail: CommunityTrail; markers: TrailMarker[] },
) {
  const e = estimateTrailArea(trail);
  return saveArea({
    id: trailAreaId(trail.id),
    name: trail.name,
    kind: 'trail',
    trailId: trail.id,
    trail: snapshot?.trail,
    markers: snapshot?.markers,
    ...e,
  });
}

/** Saves an overview of a whole county: roads, towns, terrain; not trail-level detail. */
export function saveRegionOffline(county: County) {
  return saveArea({
    id: regionAreaId(county),
    name: `${regionLabel(county)} overview`,
    kind: 'region',
    ...estimateRegionArea(county),
  });
}

async function saveArea(
  base: Pick<OfflineArea, 'id' | 'name' | 'kind' | 'trailId' | 'trail' | 'markers' | 'bounds' | 'minZoom' | 'maxZoom'> & {
    tiles: number;
  },
) {
  await load();
  if (state.progress[base.id] != null) return;
  if (base.tiles > MAX_TILES) throw new Error('That area is too big to save at once.');

  setState({ progress: { ...state.progress, [base.id]: 0 } });
  const others = () => state.areas.filter((a) => a.id !== base.id);
  try {
    const plan = await buildOfflineStyle();
    const area: OfflineArea = {
      id: base.id,
      name: base.name,
      kind: base.kind,
      trailId: base.trailId,
      trail: base.trail,
      markers: base.markers,
      bounds: base.bounds,
      minZoom: base.minZoom,
      maxZoom: base.maxZoom,
      plan: { templates: plan.templates, extraUrls: plan.extraUrls },
      savedAt: new Date().toISOString(),
      status: 'saving',
      tileCount: base.tiles,
      bytes: 0,
    };
    await persist([...others(), area]);

    const { bytes, failed } = await downloadArea(area, (done, total) =>
      setState({ progress: { ...state.progress, [base.id]: done / total } }),
    );
    await saveOfflineStyle(plan.style);
    await persist([
      ...others(),
      { ...area, bytes, status: failed ? 'partial' : 'complete', error: failed ? `${failed} files didn’t download` : undefined },
    ]);
  } catch (e) {
    const existing = state.areas.find((a) => a.id === base.id);
    if (existing) {
      await persist([
        ...others(),
        { ...existing, status: 'failed', error: e instanceof Error ? e.message : 'Download failed' },
      ]);
    }
    throw e;
  } finally {
    const { [base.id]: _done, ...rest } = state.progress;
    setState({ progress: rest });
  }
}

export async function removeOfflineArea(id: string) {
  await load();
  const area = state.areas.find((a) => a.id === id);
  if (!area) return;
  const remaining = state.areas.filter((a) => a.id !== id);
  await deleteAreaData(area, remaining);
  await persist(remaining);
}

export function formatBytes(bytes: number) {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}
