import { filterNewPoints, type TrackPoint } from '@/lib/geo';

import type { LocalTrail, LocalTrailSummary, TrackStore, TrailPhoto } from './types';

// The browser only records while the page is open, so localStorage is plenty.
const KEYS = {
  activePoints: 'trailledger.activePoints',
  activeStartedAt: 'trailledger.activeStartedAt',
  activePhotos: 'trailledger.activePhotos',
  trails: 'trailledger.trails',
};

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('Could not save to browser storage', error);
  }
}

const readTrails = () => read<LocalTrail[]>(KEYS.trails, []);

export const trackStore: TrackStore = {
  async getActivePoints() {
    return read<TrackPoint[]>(KEYS.activePoints, []);
  },

  async appendActivePoints(points) {
    const existing = read<TrackPoint[]>(KEYS.activePoints, []);
    const kept = filterNewPoints(points, existing.at(-1));
    if (kept.length) write(KEYS.activePoints, [...existing, ...kept]);
    return kept;
  },

  async getActiveStartedAt() {
    return read<number | null>(KEYS.activeStartedAt, null);
  },

  async setActiveStartedAt(startedAt) {
    write(KEYS.activeStartedAt, startedAt);
  },

  async getActivePhotos() {
    return read<TrailPhoto[]>(KEYS.activePhotos, []);
  },

  async setActivePhotos(photos) {
    write(KEYS.activePhotos, photos);
  },

  async clearActive() {
    try {
      localStorage.removeItem(KEYS.activePoints);
      localStorage.removeItem(KEYS.activeStartedAt);
      localStorage.removeItem(KEYS.activePhotos);
    } catch {
      // Storage unavailable (private mode); nothing to clear.
    }
  },

  async saveLocalTrail(trail) {
    write(KEYS.trails, [...readTrails().filter((t) => t.id !== trail.id), trail]);
  },

  async listLocalTrails(): Promise<LocalTrailSummary[]> {
    return readTrails()
      .sort((a, b) => b.recordedAt - a.recordedAt)
      .map(({ points: _points, ...summary }) => summary);
  },

  async getLocalTrail(id) {
    return readTrails().find((t) => t.id === id) ?? null;
  },

  async deleteLocalTrail(id) {
    write(
      KEYS.trails,
      readTrails().filter((t) => t.id !== id),
    );
  },
};
