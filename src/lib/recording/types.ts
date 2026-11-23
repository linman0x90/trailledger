import type { TrackPoint, TrackStats } from '@/lib/geo';

export type Difficulty = 'easy' | 'moderate' | 'hard';

/** A trail saved on this device. Uploaded to the server once sign-in exists. */
export type LocalTrail = {
  id: string;
  name: string;
  difficulty: Difficulty | null;
  description: string | null;
  points: TrackPoint[];
  stats: TrackStats;
  recordedAt: number;
  createdAt: number;
  syncStatus: 'pending' | 'synced';
  remoteId: string | null;
  /** Where `points[].ele` came from. Older trails without this used GPS. */
  elevationSource?: 'gps' | 'dem';
};

export type LocalTrailSummary = Omit<LocalTrail, 'points'>;

/**
 * Same functions on every platform: SQLite on iOS/Android (store.ts),
 * browser localStorage on web (store.web.ts).
 */
export type TrackStore = {
  /** Points of the in-progress recording, oldest first. */
  getActivePoints(): Promise<TrackPoint[]>;
  /** Filters out noise, stores what's left, and returns the points that were kept. */
  appendActivePoints(points: TrackPoint[]): Promise<TrackPoint[]>;
  getActiveStartedAt(): Promise<number | null>;
  setActiveStartedAt(startedAt: number): Promise<void>;
  clearActive(): Promise<void>;

  saveLocalTrail(trail: LocalTrail): Promise<void>;
  listLocalTrails(): Promise<LocalTrailSummary[]>;
  getLocalTrail(id: string): Promise<LocalTrail | null>;
  deleteLocalTrail(id: string): Promise<void>;
};
