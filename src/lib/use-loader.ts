import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { errorMessage } from './error-message';

/**
 * Runs `load` whenever the screen comes into focus and on `reload()`.
 * `load` should be stable (wrap it in useCallback) so it doesn't loop.
 * `data` is undefined until the first load finishes.
 */
export function useLoader<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  /** When `data` last arrived, for "3h ago" labels. */
  const [loadedAt, setLoadedAt] = useState(0);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const run = ++latest.current;
    try {
      const next = await load();
      if (run !== latest.current) return;
      setData(next);
      setLoadedAt(Date.now());
      setError(null);
    } catch (e) {
      if (run !== latest.current) return;
      setError(errorMessage(e));
    }
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, error, loadedAt, reload, setData };
}
