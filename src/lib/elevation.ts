import { decode } from 'fast-png';

import { applyTerrainHeights, demElevations, TERRARIUM_URL, type TileLoader } from './dem';
import { trackStats, type TrackPoint } from './geo';
import type { LocalTrail } from './recording/types';

/** Fetches and decodes one terrain tile. On the web, tiles saved for offline use come from the device. */
const loadTerrariumTile: TileLoader = async (z, x, y) => {
  const url = TERRARIUM_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const response = await fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Terrain tile HTTP ${response.status}`);
  const png = decode(new Uint8Array(await response.arrayBuffer()));
  return { width: png.width, height: png.height, channels: png.channels, data: png.data };
};

/**
 * The same points with terrain heights instead of GPS altitude, or null if
 * the terrain data couldn't be loaded (no signal, too slow).
 */
export async function terrainCorrectedPoints<P extends TrackPoint>(points: P[], timeoutMs = 20_000): Promise<P[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const heights = await Promise.race([
      demElevations(points, loadTerrariumTile),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
      }),
    ]);
    return applyTerrainHeights(points, heights);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** A device trail with terrain heights and recomputed climb/descent, or null if that wasn't possible. */
export async function correctLocalTrail(trail: LocalTrail): Promise<LocalTrail | null> {
  const points = await terrainCorrectedPoints(trail.points);
  if (!points) return null;
  return { ...trail, points, stats: trackStats(points), elevationSource: 'dem' };
}

export const ELEVATION_SOURCE_LABEL = {
  dem: 'Heights from USGS terrain data.',
  gps: 'Heights from the phone’s GPS, which can be off by tens of feet.',
} as const;
