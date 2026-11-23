import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from './auth';
import { fetchSharedTrailLines } from './community';
import { kv } from './kv';

/**
 * Shared trails for the map, refreshed when the screen comes into focus: the
 * signed-in neighbor's own, their groups' and public ones, or just the public
 * ones when signed out. With no signal, the last set loaded for the same
 * person (or for signed-out visitors) is used, also after an app restart.
 */
export function useSharedTrailLines() {
  const { ready, userId } = useAuth();
  // Whose trails these are, so a different account (or a signed-out visitor) never sees another's.
  const viewer = ready ? (userId ?? 'public') : null;
  const [loaded, setLoaded] = useState<{ viewer: string; lines: GeoJSON.FeatureCollection<GeoJSON.LineString> }>();

  useFocusEffect(
    useCallback(() => {
      if (!viewer) return;
      let cancelled = false;
      const key = `trailledger.sharedLines.${viewer}`;
      fetchSharedTrailLines()
        .then((lines) => {
          if (!cancelled) setLoaded({ viewer, lines });
          // Kept so the map still shows these trails with no signal.
          kv.set(key, lines).catch(() => undefined);
        })
        .catch(async () => {
          const saved = await kv.get<GeoJSON.FeatureCollection<GeoJSON.LineString>>(key);
          if (saved && !cancelled) setLoaded((current) => current ?? { viewer, lines: saved });
        });
      return () => {
        cancelled = true;
      };
    }, [viewer]),
  );
  return loaded && loaded.viewer === viewer ? loaded.lines : undefined;
}
