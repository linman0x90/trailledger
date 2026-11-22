import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from './auth';
import { fetchSharedTrailLines } from './community';

/**
 * Trails the signed-in neighbor can see (their own and their groups'),
 * refreshed when the screen comes into focus. Offline, the last loaded set
 * stays on the map; signing out clears it.
 */
export function useSharedTrailLines() {
  const { userId } = useAuth();
  // Remember whose trails these are, so a different (or no) account never sees them.
  const [loaded, setLoaded] = useState<{ userId: string; lines: GeoJSON.FeatureCollection<GeoJSON.LineString> }>();

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      fetchSharedTrailLines()
        .then((lines) => !cancelled && setLoaded({ userId, lines }))
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );
  return loaded && loaded.userId === userId ? loaded.lines : undefined;
}
