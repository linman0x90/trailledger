/**
 * Ground elevation from terrain tiles, used to replace the phone's GPS
 * altitude (often off by 10–30 m, which inflates climb totals).
 *
 * The tiles are the AWS "Terrain Tiles" dataset (USGS 3DEP in the US), the
 * same ones the map uses for shading. Each pixel's height is packed into its
 * color ("Terrarium" encoding). At zoom 14 a pixel is about 6.5 m across in
 * Mason County, close to the ~10 m source data.
 *
 * Pure: tile loading is passed in, so this can be unit-tested with plain Node.
 */

export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const DEM_ZOOM = 14;
const TILE_SIZE = 256;

/** A decoded tile: pixel rows, `channels` values per pixel (RGB or RGBA). */
export type DemTile = { width: number; height: number; channels: number; data: ArrayLike<number> };
export type TileLoader = (z: number, x: number, y: number) => Promise<DemTile | null>;

export function terrariumHeight(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/** Position in "world pixels" at zoom z (tile x * 256 + pixel within the tile). */
export function worldPixel(lat: number, lon: number, z: number) {
  const size = TILE_SIZE * 2 ** z;
  const rad = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * size,
  };
}

/**
 * Heights for each point, bilinearly interpolated between the four nearest
 * pixel centers (which may sit in neighboring tiles). null where there's no data.
 */
export async function demElevations(
  points: { lat: number; lon: number }[],
  loadTile: TileLoader,
  z = DEM_ZOOM,
): Promise<(number | null)[]> {
  const positions = points.map((p) => worldPixel(p.lat, p.lon, z));

  // Load every tile any interpolation will touch, once, in parallel.
  const keys = new Set<string>();
  for (const { x, y } of positions) {
    for (const gx of [Math.floor(x - 0.5), Math.floor(x - 0.5) + 1]) {
      for (const gy of [Math.floor(y - 0.5), Math.floor(y - 0.5) + 1]) {
        keys.add(`${Math.floor(gx / TILE_SIZE)}/${Math.floor(gy / TILE_SIZE)}`);
      }
    }
  }
  const tiles = new Map<string, DemTile | null>();
  await Promise.all(
    [...keys].map(async (key) => {
      const [tx, ty] = key.split('/').map(Number);
      tiles.set(key, await loadTile(z, tx, ty));
    }),
  );

  const height = (gx: number, gy: number): number | null => {
    const tile = tiles.get(`${Math.floor(gx / TILE_SIZE)}/${Math.floor(gy / TILE_SIZE)}`);
    if (!tile) return null;
    const px = ((gx % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
    const py = ((gy % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
    const i = (py * tile.width + px) * tile.channels;
    return terrariumHeight(tile.data[i], tile.data[i + 1], tile.data[i + 2]);
  };

  return positions.map(({ x, y }) => {
    // Pixel values describe pixel centers, half a pixel in from the corner.
    const fx = x - 0.5;
    const fy = y - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const dx = fx - x0;
    const dy = fy - y0;
    const h00 = height(x0, y0);
    const h10 = height(x0 + 1, y0);
    const h01 = height(x0, y0 + 1);
    const h11 = height(x0 + 1, y0 + 1);
    if (h00 == null || h10 == null || h01 == null || h11 == null) return null;
    const top = h00 * (1 - dx) + h10 * dx;
    const bottom = h01 * (1 - dx) + h11 * dx;
    const h = top * (1 - dy) + bottom * dy;
    // Guard against a corrupt tile.
    return h > -500 && h < 9000 ? Math.round(h * 10) / 10 : null;
  });
}

/**
 * Swaps GPS elevations for terrain heights. Returns null (keep the GPS
 * values) unless nearly every point got a terrain height.
 */
export function applyTerrainHeights<P extends { ele: number | null }>(points: P[], heights: (number | null)[]): P[] | null {
  const found = heights.filter((h) => h != null).length;
  if (!points.length || found < points.length * 0.95) return null;
  return points.map((p, i) => ({ ...p, ele: heights[i] ?? p.ele }));
}
