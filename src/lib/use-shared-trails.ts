import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from './auth';
import { fetchSharedTrailLines } from './community';
import { kv } from './kv';

/**
 * Trails the signed-in neighbor can see (their own and their groups'),
 * refreshed when the screen comes into focus. With no signal, the last loaded
 * set is used (also after an app restart); signing out hides it.
 */
export function useSharedTrailLines() {
  const { userId } = useAuth();
  // Remember whose trails these are, so a different (or no) account never sees them.
  const [loaded, setLoaded] = useState<{ userId: string; lines: GeoJSON.FeatureCollection<GeoJSON.LineString> }>();

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      const key = `trailledger.sharedLines.${userId}`;
      fetchSharedTrailLines()
        .then((lines) => {
          if (!cancelled) setLoaded({ userId, lines });
          // Kept so the map still shows your groups' trails with no signal.
          kv.set(key, lines).catch(() => undefined);
        })
        .catch(async () => {
          const saved = await kv.get<GeoJSON.FeatureCollection<GeoJSON.LineString>>(key);
          if (saved && !cancelled) setLoaded((current) => current ?? { userId, lines: saved });
        });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );
  return loaded && loaded.userId === userId ? loaded.lines : undefined;
}
