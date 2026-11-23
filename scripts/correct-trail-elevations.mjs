// Admin tool: replaces GPS heights with USGS terrain heights on shared trails
// that still have them (trails.elevation_source = 'gps'), e.g. ones shared
// before elevation correction existed or while the terrain data was unreachable.
//
// Reads trails as JSON on stdin, writes SQL on stdout (review it, then run it
// as supabase_admin). See deploy/README.md for the full command.
//
//   [{ "id": "...", "name": "...", "path": <GeoJSON LineString with Z> }, ...]

import { decode } from 'fast-png';

import { applyTerrainHeights, demElevations, TERRARIUM_URL } from '../src/lib/dem.ts';
import { toLineStringZEwkt } from '../src/lib/geo.ts';

const loadTile = async (z, x, y) => {
  const res = await fetch(TERRARIUM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`terrain tile ${z}/${x}/${y}: HTTP ${res.status}`);
  const png = decode(new Uint8Array(await res.arrayBuffer()));
  return { width: png.width, height: png.height, channels: png.channels, data: png.data };
};

let input = '';
for await (const chunk of process.stdin) input += chunk;
const trails = JSON.parse(input || '[]') ?? [];

console.log('begin;');
for (const trail of trails) {
  const points = trail.path.coordinates.map(([lon, lat, ele]) => ({ lon, lat, ele: ele ?? null, acc: null, t: 0 }));
  const heights = await demElevations(points, loadTile);
  const corrected = applyTerrainHeights(points, heights);
  if (!corrected) {
    console.log(`-- ${trail.name} (${trail.id}): not enough terrain data, left as is`);
    continue;
  }
  const before = points.map((p) => p.ele ?? 0);
  const after = corrected.map((p) => p.ele);
  const diff = after.map((a, i) => Math.abs(a - before[i]));
  console.log(
    `-- ${trail.name}: GPS ${Math.min(...before).toFixed(0)}–${Math.max(...before).toFixed(0)} m, ` +
      `terrain ${Math.min(...after).toFixed(0)}–${Math.max(...after).toFixed(0)} m, ` +
      `mean change ${(diff.reduce((a, b) => a + b, 0) / diff.length).toFixed(1)} m`,
  );
  const ewkt = toLineStringZEwkt(corrected).replaceAll("'", "''");
  console.log(
    `update public.trails set path = '${ewkt}', elevation_source = 'dem' where id = '${trail.id}' and elevation_source = 'gps';`,
  );
}
console.log('commit;');
