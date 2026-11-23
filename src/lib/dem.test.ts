import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applyTerrainHeights, demElevations, terrariumHeight, worldPixel, type DemTile } from './dem.ts';

/** Encodes a height the way Terrarium tiles do. */
function encode(h: number): [number, number, number] {
  const v = h + 32768;
  const r = Math.floor(v / 256);
  const g = Math.floor(v % 256);
  const b = Math.round((v - Math.floor(v)) * 256);
  return [r, g, b];
}

/** A fake tile whose height is a function of world pixel position. */
function fakeTile(tx: number, ty: number, f: (gx: number, gy: number) => number): DemTile {
  const data = new Uint8Array(256 * 256 * 3);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const [r, g, b] = encode(f(tx * 256 + x, ty * 256 + y));
      data.set([r, g, b], (y * 256 + x) * 3);
    }
  }
  return { width: 256, height: 256, channels: 3, data };
}

describe('terrariumHeight', () => {
  it('decodes the color packing', () => {
    assert.equal(terrariumHeight(128, 0, 0), 0);
    assert.equal(terrariumHeight(...encode(152.5)), 152.5);
    assert.equal(terrariumHeight(...encode(-12)), -12);
  });
});

describe('demElevations', () => {
  // Height rises steadily eastward (realistic values), so bilinear interpolation is exact.
  const slope = (gx: number) => 3000 + (gx - 1_000_000) * 0.005;
  const loader = async (_z: number, x: number, y: number) => fakeTile(x, y, slope);

  it('interpolates between pixel centers', async () => {
    const lat = 47.2;
    const lon = -123.1;
    const { x } = worldPixel(lat, lon, 14);
    const [h] = await demElevations([{ lat, lon }], loader);
    // The value at a pixel center x+0.5 is slope(x), so at position x it's slope(x - 0.5).
    assert.ok(h != null && Math.abs(h - slope(x - 0.5)) < 0.11, `${h} vs ${slope(x - 0.5)}`);
  });

  it('reads across tile edges', async () => {
    // Exactly on a tile boundary at zoom 14.
    const lon = (5144 / 2 ** 14) * 360 - 180;
    const heights = await demElevations([{ lat: 47.2, lon }], loader);
    const { x } = worldPixel(47.2, lon, 14);
    assert.ok(Math.abs(heights[0]! - slope(x - 0.5)) < 0.11);
  });

  it('loads each tile once and returns null where tiles are missing', async () => {
    let loads = 0;
    const heights = await demElevations(
      [
        { lat: 47.2, lon: -123.1 },
        { lat: 47.2001, lon: -123.1001 },
      ],
      async () => {
        loads++;
        return null;
      },
    );
    assert.deepEqual(heights, [null, null]);
    assert.ok(loads <= 4);
  });
});

describe('applyTerrainHeights', () => {
  const pts = Array.from({ length: 40 }, () => ({ ele: 5 as number | null }));

  it('replaces elevations when nearly all points have terrain data', () => {
    const out = applyTerrainHeights(pts, pts.map((_, i) => (i === 0 ? null : 100)));
    assert.ok(out);
    assert.equal(out[0].ele, 5);
    assert.equal(out[1].ele, 100);
  });

  it('gives up when too much is missing', () => {
    assert.equal(applyTerrainHeights(pts, pts.map((_, i) => (i < 5 ? null : 100))), null);
    assert.equal(applyTerrainHeights([], []), null);
  });
});
