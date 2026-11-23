import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { countTiles, latToTileY, lonToTileX, padBounds, tilesIn, tileUrl, type Bounds } from './tiles.ts';

describe('tile coordinates', () => {
  // Inverse formulas: a tile's west and north edges.
  const tileLon = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
  const tileLat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

  it('picks the tile whose edges contain the point', () => {
    for (const [lon, lat] of [
      [-123.1, 47.215],
      [-122.75, 47.65],
      [0.5, -33.9],
    ]) {
      for (const z of [0, 7, 12, 14]) {
        const x = lonToTileX(lon, z);
        const y = latToTileY(lat, z);
        assert.ok(tileLon(x, z) <= lon && lon < tileLon(x + 1, z), `x at z${z}`);
        assert.ok(tileLat(y, z) >= lat && lat > tileLat(y + 1, z), `y at z${z}`);
      }
    }
    assert.equal(latToTileY(0, 1), 1);
  });

  it('clamps to the world', () => {
    assert.equal(lonToTileX(180, 3), 7);
    assert.equal(latToTileY(89.9, 3), 0);
    assert.equal(latToTileY(-89.9, 3), 7);
  });
});

describe('tilesIn / countTiles', () => {
  const box: Bounds = [-123.11, 47.2, -123.09, 47.22];

  it('agree with each other', () => {
    const tiles = [...tilesIn(box, 8, 14)];
    assert.equal(tiles.length, countTiles(box, 8, 14));
    assert.deepEqual(tiles[0], { z: 8, x: lonToTileX(-123.11, 8), y: latToTileY(47.22, 8) });
    assert.ok(tiles.every((t, i) => i === 0 || t.z >= tiles[i - 1].z));
  });

  it('keeps a county-sized download small at overview zooms', () => {
    const county: Bounds = [-123.6, 47.05, -122.75, 47.65];
    const n = countTiles(county, 7, 12);
    assert.ok(n > 50 && n < 400, `${n}`);
  });
});

describe('tileUrl and padBounds', () => {
  it('fills templates', () => {
    assert.equal(tileUrl('https://t/{z}/{x}/{y}.png', { z: 3, x: 1, y: 2 }), 'https://t/3/1/2.png');
  });

  it('pads by roughly the right distance', () => {
    const [w, s, e, n] = padBounds([-123.1, 47.2, -123.1, 47.2], 1000);
    assert.ok(Math.abs(n - s - 2000 / 111_320) < 1e-9);
    // A degree of longitude is shorter at 47°N, so the padding in degrees is larger.
    assert.ok(e - w > n - s);
  });
});
