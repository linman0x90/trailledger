import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { fetchSharedTrailLines } from './community';

/**
 * Every trail neighbors have shared, refreshed when the screen comes into
 * focus. Offline, the last loaded set stays on the map.
 */
export function useSharedTrailLines() {
  const [lines, setLines] = useState<GeoJSON.FeatureCollection<GeoJSON.LineString>>();
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      fetchSharedTrailLines()
        .then((next) => !cancelled && setLines(next))
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, []),
  );
  return lines;
}
