/**
 * Web-Mercator tile math for offline map downloads. Pure, so it can be
 * unit-tested with plain Node (`npm test`).
 */

/** [west, south, east, north] in degrees. */
export type Bounds = [number, number, number, number];
export type Tile = { z: number; x: number; y: number };

const MAX_LAT = 85.0511287798;

export function lonToTileX(lon: number, z: number): number {
  const n = 2 ** z;
  return Math.min(n - 1, Math.max(0, Math.floor(((lon + 180) / 360) * n)));
}

export function latToTileY(lat: number, z: number): number {
  const n = 2 ** z;
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return Math.min(n - 1, Math.max(0, y));
}

/** The x/y tile range covering `bounds` at zoom `z` (inclusive). */
export function tileRange(bounds: Bounds, z: number) {
  const [west, south, east, north] = bounds;
  return {
    minX: lonToTileX(west, z),
    maxX: lonToTileX(east, z),
    // Tile y grows southward.
    minY: latToTileY(north, z),
    maxY: latToTileY(south, z),
  };
}

export function countTiles(bounds: Bounds, minZoom: number, maxZoom: number): number {
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    const r = tileRange(bounds, z);
    total += (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1);
  }
  return total;
}

/** Every tile covering `bounds` from `minZoom` to `maxZoom`, lowest zoom first. */
export function* tilesIn(bounds: Bounds, minZoom: number, maxZoom: number): Generator<Tile> {
  for (let z = minZoom; z <= maxZoom; z++) {
    const r = tileRange(bounds, z);
    for (let x = r.minX; x <= r.maxX; x++) {
      for (let y = r.minY; y <= r.maxY; y++) yield { z, x, y };
    }
  }
}

/** Fills a {z}/{x}/{y} URL template. */
export function tileUrl(template: string, t: Tile): string {
  return template.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y));
}

/** Grows bounds by `meters` on every side (so the map around a trail is saved too). */
export function padBounds(bounds: Bounds, meters: number): Bounds {
  const [west, south, east, north] = bounds;
  const dLat = meters / 111_320;
  const midLat = ((south + north) / 2) * (Math.PI / 180);
  const dLon = meters / (111_320 * Math.max(0.01, Math.cos(midLat)));
  return [west - dLon, south - dLat, east + dLon, north + dLat];
}
