import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  distanceBetween,
  elevationChange,
  filterNewPoints,
  formatDistance,
  formatDuration,
  formatElevation,
  nearestPoint,
  smoothElevations,
  toLineStringZEwkt,
  toPointZEwkt,
  trackStats,
  type TrackPoint,
} from './geo.ts';

const pt = (lat: number, lon: number, ele: number | null, t: number, acc: number | null = 5): TrackPoint => ({
  lat,
  lon,
  ele,
  acc,
  t,
});

describe('distanceBetween', () => {
  it('matches a known distance (Shelton to Union latitude, ~15.8 km due north)', () => {
    const d = distanceBetween({ lat: 47.2151, lon: -123.1007 }, { lat: 47.3576, lon: -123.1001 });
    assert.ok(Math.abs(d - 15_845) < 50, `got ${d}`);
  });

  it('agrees with PostGIS for the database smoke-test line (~537 m)', () => {
    const pts = [0, 1, 2, 3, 4].map((i) => pt(47.2 + i * 0.001, -123.1 - i * 0.001, 0, i));
    const { distanceM } = trackStats(pts);
    assert.ok(Math.abs(distanceM - 537) < 5, `got ${distanceM}`);
  });
});

describe('filterNewPoints', () => {
  it('drops inaccurate fixes', () => {
    const kept = filterNewPoints([pt(47.2, -123.1, 10, 1, 80)], undefined);
    assert.equal(kept.length, 0);
  });

  it('drops jitter while standing still and keeps real movement', () => {
    const start = pt(47.2, -123.1, 10, 0);
    const jitter = pt(47.20001, -123.1, 10, 1000); // ~1 m
    const walked = pt(47.2002, -123.1, 10, 2000); // ~22 m
    assert.deepEqual(filterNewPoints([jitter, walked], start), [walked]);
  });

  it('ignores out-of-order or duplicate timestamps', () => {
    const last = pt(47.2, -123.1, 10, 5000);
    assert.equal(filterNewPoints([pt(47.21, -123.1, 10, 4000)], last).length, 0);
  });
});

describe('elevation', () => {
  it('ignores changes under the 3 m threshold, like the database trigger', () => {
    // Same series as supabase/tests/rls_smoke.sql: gain 30, loss 5.
    assert.deepEqual(elevationChange([10, 20, 18, 40, 35]), { gain: 30, loss: 5 });
  });

  it('does not count GPS noise on flat ground as climbing', () => {
    const noisy = [100, 102, 99, 101, 100, 102, 98, 101, 100];
    assert.deepEqual(elevationChange(noisy), { gain: 0, loss: 0 });
  });

  it('median-smoothing removes a single altitude spike', () => {
    const pts = [100, 101, 160, 102, 103].map((e, i) => pt(47.2 + i * 0.001, -123.1, e, i));
    const smoothed = smoothElevations(pts);
    assert.ok(Math.max(...(smoothed as number[])) < 110, `got ${smoothed}`);
  });

  it('fills missing elevations from neighbors', () => {
    const pts = [null, 50, null, 60].map((e, i) => pt(47.2, -123.1 + i * 0.001, e, i));
    assert.ok(smoothElevations(pts).every((e) => e != null));
  });

  it('handles a track with no elevation at all', () => {
    const pts = [0, 1].map((i) => pt(47.2, -123.1 + i * 0.001, null, i));
    const stats = trackStats(pts);
    assert.equal(stats.minElevationM, null);
    assert.equal(stats.elevationGainM, 0);
  });
});

describe('toLineStringZEwkt', () => {
  it('writes lon lat ele in the format the database expects', () => {
    const ewkt = toLineStringZEwkt([pt(47.2, -123.1, 10, 0), pt(47.201, -123.101, 12, 1)]);
    assert.equal(ewkt, 'SRID=4326;LINESTRING Z (-123.1000000 47.2000000 10.0, -123.1010000 47.2010000 12.0)');
  });
});

describe('formatting', () => {
  it('formats distances, elevation and time for US hikers', () => {
    assert.equal(formatDistance(50), '164 ft');
    assert.equal(formatDistance(3218.688), '2.00 mi');
    assert.equal(formatElevation(304.8), '1,000 ft');
    assert.equal(formatElevation(null), '–');
    assert.equal(formatDuration(65_000), '1:05');
    assert.equal(formatDuration(2 * 3_600_000 + 5 * 60_000), '2h 05m');
  });
});

describe('nearestPoint', () => {
  it('finds the closest point and its distance', () => {
    const points = [
      { lat: 47.2, lon: -123.1 },
      { lat: 47.21, lon: -123.1 },
      { lat: 47.22, lon: -123.1 },
    ];
    const hit = nearestPoint(points, { lat: 47.2105, lon: -123.1 });
    assert.equal(hit?.point, points[1]);
    assert.ok(hit && hit.distanceM > 50 && hit.distanceM < 60);
    assert.equal(nearestPoint([], { lat: 0, lon: 0 }), null);
  });
});

describe('toPointZEwkt', () => {
  it('writes lon lat ele, defaulting elevation to 0', () => {
    assert.equal(toPointZEwkt({ lat: 47.2, lon: -123.1, ele: null }), 'SRID=4326;POINT Z (-123.1000000 47.2000000 0.0)');
  });
});
