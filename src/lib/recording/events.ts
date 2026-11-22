import type { TrackPoint } from '@/lib/geo';

type Listener = (points: TrackPoint[]) => void;

const listeners = new Set<Listener>();

/** Notifies the UI (if it's running) that new points were recorded. */
export function emitRecordedPoints(points: TrackPoint[]) {
  for (const listener of listeners) listener(points);
}

export function onRecordedPoints(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
