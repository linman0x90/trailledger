import * as SQLite from 'expo-sqlite';

import { filterNewPoints, type TrackPoint } from '@/lib/geo';

import { deletePhotoFile } from './photo-files';
import type { LocalTrail, LocalTrailSummary, TrackStore, TrailPhoto } from './types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb() {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('trailledger.db');
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS active_points (
        t INTEGER PRIMARY KEY NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        ele REAL,
        acc REAL
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
      CREATE TABLE IF NOT EXISTS local_trails (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        difficulty TEXT,
        description TEXT,
        points TEXT NOT NULL,
        stats TEXT NOT NULL,
        recorded_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        remote_id TEXT
      );
    `);
    // Columns added after the first release.
    const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(local_trails)');
    const has = (name: string) => columns.some((c) => c.name === name);
    if (!has('extra')) await db.execAsync('ALTER TABLE local_trails ADD COLUMN extra TEXT');
    return db;
  })();
  return dbPromise;
}

// Location batches can arrive back to back from the background task; run
// appends one at a time so each sees the previous batch's last point.
let appendQueue: Promise<unknown> = Promise.resolve();

type TrailRow = {
  id: string;
  name: string;
  difficulty: LocalTrail['difficulty'];
  description: string | null;
  points?: string;
  stats: string;
  recorded_at: number;
  created_at: number;
  sync_status: LocalTrail['syncStatus'];
  remote_id: string | null;
  /** JSON of the fields below that have no column of their own. */
  extra: string | null;
};

/** Kept in the `extra` column. */
type Extra = Pick<LocalTrail, 'elevationSource' | 'photos' | 'coverPhotoId'>;

function rowToSummary(row: TrailRow): LocalTrailSummary {
  const extra: Extra = row.extra ? JSON.parse(row.extra) : {};
  return {
    ...extra,
    id: row.id,
    name: row.name,
    difficulty: row.difficulty,
    description: row.description,
    stats: JSON.parse(row.stats),
    recordedAt: row.recorded_at,
    createdAt: row.created_at,
    syncStatus: row.sync_status,
    remoteId: row.remote_id,
  };
}

export const trackStore: TrackStore = {
  async getActivePoints() {
    const db = await getDb();
    return db.getAllAsync<TrackPoint>('SELECT t, lat, lon, ele, acc FROM active_points ORDER BY t');
  },

  appendActivePoints(points) {
    const run = appendQueue.then(async () => {
      const db = await getDb();
      const last = await db.getFirstAsync<TrackPoint>(
        'SELECT t, lat, lon, ele, acc FROM active_points ORDER BY t DESC LIMIT 1',
      );
      const kept = filterNewPoints(points, last ?? undefined);
      if (kept.length) {
        await db.withTransactionAsync(async () => {
          for (const p of kept) {
            await db.runAsync(
              'INSERT OR IGNORE INTO active_points (t, lat, lon, ele, acc) VALUES (?, ?, ?, ?, ?)',
              p.t,
              p.lat,
              p.lon,
              p.ele,
              p.acc,
            );
          }
        });
      }
      return kept;
    });
    appendQueue = run.catch(() => undefined);
    return run;
  },

  async getActiveStartedAt() {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'active_started_at'");
    return row ? Number(row.value) : null;
  },

  async setActiveStartedAt(startedAt) {
    const db = await getDb();
    await db.runAsync(
      "INSERT INTO meta (key, value) VALUES ('active_started_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      String(startedAt),
    );
  },

  async getActivePhotos() {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = 'active_photos'");
    return row ? (JSON.parse(row.value) as TrailPhoto[]) : [];
  },

  async setActivePhotos(photos) {
    const db = await getDb();
    await db.runAsync(
      "INSERT INTO meta (key, value) VALUES ('active_photos', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      JSON.stringify(photos),
    );
  },

  async clearActive() {
    const db = await getDb();
    await db.execAsync(
      "DELETE FROM active_points; DELETE FROM meta WHERE key IN ('active_started_at', 'active_photos');",
    );
  },

  async saveLocalTrail(trail) {
    const db = await getDb();
    await db.runAsync(
      `INSERT OR REPLACE INTO local_trails
         (id, name, difficulty, description, points, stats, recorded_at, created_at, sync_status, remote_id, extra)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      trail.id,
      trail.name,
      trail.difficulty,
      trail.description,
      JSON.stringify(trail.points),
      JSON.stringify(trail.stats),
      trail.recordedAt,
      trail.createdAt,
      trail.syncStatus,
      trail.remoteId,
      JSON.stringify({
        elevationSource: trail.elevationSource,
        photos: trail.photos,
        coverPhotoId: trail.coverPhotoId,
      } satisfies Extra),
    );
  },

  async listLocalTrails() {
    const db = await getDb();
    const rows = await db.getAllAsync<TrailRow>(
      `SELECT id, name, difficulty, description, stats, recorded_at, created_at, sync_status, remote_id, extra
       FROM local_trails ORDER BY recorded_at DESC`,
    );
    return rows.map(rowToSummary);
  },

  async getLocalTrail(id) {
    const db = await getDb();
    const row = await db.getFirstAsync<TrailRow>('SELECT * FROM local_trails WHERE id = ?', id);
    return row ? { ...rowToSummary(row), points: JSON.parse(row.points ?? '[]') } : null;
  },

  async deleteLocalTrail(id) {
    const db = await getDb();
    const row = await db.getFirstAsync<Pick<TrailRow, 'extra'>>('SELECT extra FROM local_trails WHERE id = ?', id);
    await db.runAsync('DELETE FROM local_trails WHERE id = ?', id);
    const extra: Extra = row?.extra ? JSON.parse(row.extra) : {};
    for (const photo of extra.photos ?? []) deletePhotoFile(photo.uri);
  },
};
