import { OfflineManager, type OfflinePack } from '@maplibre/maplibre-react-native';

import { SITE_URL } from './config';
import { BASEMAP_STYLE_URL, type OfflineStylePlan } from './map-style';
import type { Bounds } from './tiles';

export type AreaFiles = {
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
  plan: Pick<OfflineStylePlan, 'templates' | 'extraUrls'>;
};

/** Hillshading tiles live in their own tiny style (public/offline/dem-style.json) so a pack can download them. */
const DEM_STYLE_URL = `${SITE_URL}/offline/dem-style.json`;

export const offlineSupported = () => true;

/**
 * iOS/Android: MapLibre's own offline packs, one for the basemap and one for
 * the elevation tiles. They live in MapLibre's database and are used
 * automatically whenever the network isn't.
 */
export async function downloadArea(
  area: AreaFiles & { id: string },
  onProgress: (done: number, total: number) => void,
): Promise<{ bytes: number; failed: number }> {
  const parts = [
    { part: 'basemap', mapStyle: BASEMAP_STYLE_URL },
    { part: 'elevation', mapStyle: DEM_STYLE_URL },
  ];
  const progress = new Map<string, { done: number; total: number; bytes: number }>();
  const report = () => {
    let done = 0;
    let total = 0;
    for (const p of progress.values()) {
      done += p.done;
      total += p.total;
    }
    onProgress(done, Math.max(total, 1));
  };

  const results = await Promise.all(
    parts.map(
      ({ part, mapStyle }) =>
        new Promise<number>((resolve, reject) => {
          OfflineManager.createPack(
            {
              mapStyle,
              bounds: area.bounds,
              minZoom: area.minZoom,
              maxZoom: area.maxZoom,
              metadata: { areaId: area.id, part },
            },
            (_pack, status) => {
              progress.set(part, {
                done: status.completedResourceCount,
                total: status.requiredResourceCount,
                bytes: status.completedResourceSize,
              });
              report();
              if (status.state === 'complete') resolve(status.completedResourceSize);
            },
            (_pack, error) => reject(new Error(error.message)),
          ).catch(reject);
        }),
    ),
  );
  return { bytes: results.reduce((a, b) => a + b, 0), failed: 0 };
}

export async function deleteAreaData(area: { id: string }, _remaining: AreaFiles[]) {
  const packs: OfflinePack[] = await OfflineManager.getPacks();
  // MapLibre keeps resources another pack still needs.
  for (const pack of packs) if (pack.metadata?.areaId === area.id) await OfflineManager.deletePack(pack.id);
}
