import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { toLineString } from '@/lib/geo';

import { coverOf } from './trail-photos';

import { trackStore } from './store';
import type { LocalTrailSummary } from './types';

/** Saved trails on this device, refreshed whenever the screen comes into focus. */
export function useLocalTrails() {
  const [trails, setTrails] = useState<LocalTrailSummary[] | null>(null);
  const refresh = useCallback(() => {
    trackStore.listLocalTrails().then(setTrails);
  }, []);
  useFocusEffect(refresh);
  return { trails, refresh };
}

/**
 * Trails saved on this device but not shared, as one GeoJSON collection for
 * the map. Shared ones come from the server instead.
 */
export function useLocalTrailLines() {
  const [lines, setLines] = useState<GeoJSON.FeatureCollection<GeoJSON.LineString>>();
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const summaries = (await trackStore.listLocalTrails()).filter((s) => s.syncStatus !== 'synced');
        const full = await Promise.all(summaries.map((s) => trackStore.getLocalTrail(s.id)));
        if (cancelled) return;
        setLines({
          type: 'FeatureCollection',
          features: full
            .filter((t) => t != null && t.points.length > 1)
            .map((t) => ({
              type: 'Feature',
              id: t!.id,
              properties: {
                id: t!.id,
                name: t!.name,
                shared: false,
                difficulty: t!.difficulty,
                distanceM: t!.stats.distanceM,
                gainM: t!.stats.elevationGainM,
                coverUri: coverOf(t!.photos, t!.coverPhotoId)?.uri ?? null,
              },
              geometry: toLineString(t!.points),
            })),
        });
      })();
      return () => {
        cancelled = true;
      };
    }, []),
  );
  return lines;
}
