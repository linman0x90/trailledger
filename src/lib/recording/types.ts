import type { TrackPoint, TrackStats } from '@/lib/geo';

export type Difficulty = 'easy' | 'moderate' | 'hard';

/** A photo taken (or picked) while recording a trail, kept on the device. */
export type TrailPhoto = {
  id: string;
  /** The file on this device (a data: address in the browser). */
  uri: string;
  width: number;
  height: number;
  lat: number;
  lon: number;
  ele: number | null;
  takenAt: number;
  /** From the photo's own GPS, or where the phone was when it was added. */
  locationSource: 'exif' | 'device';
};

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
  /** Photos taken while recording. */
  photos?: TrailPhoto[];
  /** The photo shown as the trail's thumbnail (the first one if unset). */
  coverPhotoId?: string | null;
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
  /** Photos added to the in-progress recording, oldest first. */
  getActivePhotos(): Promise<TrailPhoto[]>;
  setActivePhotos(photos: TrailPhoto[]): Promise<void>;
  /** Forgets the in-progress recording: its points, start time and photo list (not the photo files). */
  clearActive(): Promise<void>;

  saveLocalTrail(trail: LocalTrail): Promise<void>;
  listLocalTrails(): Promise<LocalTrailSummary[]>;
  getLocalTrail(id: string): Promise<LocalTrail | null>;
  deleteLocalTrail(id: string): Promise<void>;
};
