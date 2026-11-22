import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { trackStats, type TrackPoint } from '@/lib/geo';

import { onRecordedPoints } from './events';
import { isRecordingRunning, startRecording, stopRecording } from './recorder';
import { trackStore } from './store';
import { errorMessage } from '../error-message';

/**
 * - idle: nothing in progress
 * - recording: location updates are flowing
 * - interrupted: there are recorded points but updates stopped (the app or
 *   phone restarted mid-hike); the user can resume or finish
 */
export type RecorderStatus = 'loading' | 'idle' | 'starting' | 'recording' | 'interrupted';

type StoredState = { points: TrackPoint[]; startedAt: number | null; status: RecorderStatus };

async function readStoredState(): Promise<StoredState> {
  const [points, startedAt, running] = await Promise.all([
    trackStore.getActivePoints(),
    trackStore.getActiveStartedAt(),
    isRecordingRunning(),
  ]);
  return { points, startedAt, status: running ? 'recording' : startedAt != null ? 'interrupted' : 'idle' };
}

export function useTrackRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('loading');
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [background, setBackground] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((state: StoredState) => {
    setPoints(state.points);
    setStartedAt(state.startedAt);
    setStatus(state.status);
  }, []);

  const reload = useCallback(async () => apply(await readStoredState()), [apply]);

  useEffect(() => {
    readStoredState().then(apply);
    const unsubscribe = onRecordedPoints((added) => setPoints((current) => [...current, ...added]));
    // Background points may have been stored while the JS side was asleep.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [apply, reload]);

  const start = useCallback(async () => {
    setError(null);
    setStatus('starting');
    try {
      const result = await startRecording();
      setBackground(result.background);
      await reload();
    } catch (e) {
      setError(errorMessage(e));
      await reload();
    }
  }, [reload]);

  /** Stops location updates. The points stay stored until saved or discarded. */
  const stop = useCallback(async () => {
    await stopRecording();
    await reload();
  }, [reload]);

  const discard = useCallback(async () => {
    await stopRecording();
    await trackStore.clearActive();
    await reload();
  }, [reload]);

  const stats = useMemo(() => trackStats(points), [points]);

  return { status, points, startedAt, stats, background, error, start, stop, discard };
}
