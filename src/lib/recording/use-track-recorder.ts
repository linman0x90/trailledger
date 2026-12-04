import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { trackStats, type TrackPoint } from '@/lib/geo';

import { onRecordedPoints } from './events';
import { isRecordingRunning, startRecording, stopRecording } from './recorder';
import { trackStore } from './store';
import { deleteTrailPhotos, pickTrailPhotos } from './trail-photos';
import type { TrailPhoto } from './types';
import { errorMessage } from '../error-message';

/**
 * - idle: nothing in progress
 * - recording: location updates are flowing
 * - interrupted: there are recorded points but updates stopped (the app or
 *   phone restarted mid-hike); the user can resume or finish
 */
export type RecorderStatus = 'loading' | 'idle' | 'starting' | 'recording' | 'interrupted';

type StoredState = { points: TrackPoint[]; startedAt: number | null; photos: TrailPhoto[]; status: RecorderStatus };

async function readStoredState(): Promise<StoredState> {
  const [points, startedAt, photos, running] = await Promise.all([
    trackStore.getActivePoints(),
    trackStore.getActiveStartedAt(),
    trackStore.getActivePhotos(),
    isRecordingRunning(),
  ]);
  return { points, startedAt, photos, status: running ? 'recording' : startedAt != null ? 'interrupted' : 'idle' };
}

export function useTrackRecorder() {
  const [status, setStatus] = useState<RecorderStatus>('loading');
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [photos, setPhotos] = useState<TrailPhoto[]>([]);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [background, setBackground] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((state: StoredState) => {
    setPoints(state.points);
    setStartedAt(state.startedAt);
    setPhotos(state.photos);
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
    deleteTrailPhotos(await trackStore.getActivePhotos());
    await trackStore.clearActive();
    await reload();
  }, [reload]);

  /** Takes or picks photos for the trail being recorded. */
  const addPhotos = useCallback(
    async (source: 'camera' | 'library') => {
      setError(null);
      setAddingPhoto(true);
      try {
        const last = points.at(-1);
        const added = await pickTrailPhotos(source, last ? { lat: last.lat, lon: last.lon, ele: last.ele } : null);
        if (!added.length) return;
        const all = [...(await trackStore.getActivePhotos()), ...added];
        await trackStore.setActivePhotos(all);
        setPhotos(all);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setAddingPhoto(false);
      }
    },
    [points],
  );

  const stats = useMemo(() => trackStats(points), [points]);

  return { status, points, startedAt, stats, background, error, photos, addingPhoto, start, stop, discard, addPhotos };
}
