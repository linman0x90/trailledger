import type { OfflineStylePlan } from './map-style';
import { tilesIn, tileUrl, type Bounds } from './tiles';

/** Must match TILE_CACHE in public/service-worker.js (which also saves the app itself). */
const TILE_CACHE = 'trailledger-tiles-v1';
const PARALLEL = 6;

export type AreaFiles = {
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
  plan: Pick<OfflineStylePlan, 'templates' | 'extraUrls'>;
};

export const offlineSupported = () =>
  typeof window !== 'undefined' && 'caches' in window && 'serviceWorker' in navigator;

/** Every URL an area needs: tiles for each source within its zooms, plus fonts and sprites. */
export function areaUrls(area: AreaFiles): string[] {
  const urls: string[] = [];
  for (const t of area.plan.templates) {
    const min = Math.max(area.minZoom, t.minzoom);
    const max = Math.min(area.maxZoom, t.maxzoom);
    if (min > max) continue;
    for (const tile of tilesIn(area.bounds, min, max)) urls.push(tileUrl(t.template, tile));
  }
  return [...urls, ...area.plan.extraUrls];
}

/**
 * Downloads an area's map files into the browser's Cache Storage, where the
 * service worker (public/service-worker.js) serves them from when there's no signal.
 */
export async function downloadArea(
  area: AreaFiles,
  onProgress: (done: number, total: number) => void,
): Promise<{ bytes: number; failed: number }> {
  // Ask the browser not to clear this storage when space runs low.
  await navigator.storage?.persist?.().catch(() => false);

  const cache = await caches.open(TILE_CACHE);
  const urls = areaUrls(area);
  let next = 0;
  let done = 0;
  let bytes = 0;
  const problems: string[] = [];

  const save = async (url: string) => {
    if (await cache.match(url)) return;
    let response = await fetch(url, { mode: 'cors' });
    if (!response.ok && response.status !== 404) response = await fetch(url, { mode: 'cors' });
    // 404 = no data there (open ocean, edge of the dataset): nothing to save.
    if (response.status === 404) return;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bytes += (await response.clone().blob()).size;
    await cache.put(url, response);
    // Check it really landed: browsers can drop writes silently under storage pressure.
    if (!(await cache.match(url))) throw new Error('not stored');
  };

  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++];
      try {
        await save(url);
      } catch (e) {
        problems.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
      done++;
      if (done % 10 === 0 || done === urls.length) onProgress(done, urls.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  // Tile servers sometimes refuse a burst; give anything that failed one more, slower try.
  if (problems.length) {
    const retry = problems.splice(0).map((p) => p.slice(0, p.indexOf(': ')));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    for (const url of retry) {
      try {
        await save(url);
      } catch (e) {
        problems.push(`${url}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  if (problems.length) {
    console.warn(`Offline map: ${problems.length} file(s) not saved: ${problems.slice(0, 10).join('; ')}`);
  }
  return { bytes, failed: problems.length };
}

/** Removes an area's files, keeping any that another saved area also uses. */
export async function deleteAreaData(area: AreaFiles & { id: string }, remaining: AreaFiles[]) {
  const keep = new Set(remaining.flatMap(areaUrls));
  const cache = await caches.open(TILE_CACHE);
  for (const url of areaUrls(area)) if (!keep.has(url)) await cache.delete(url);
}
