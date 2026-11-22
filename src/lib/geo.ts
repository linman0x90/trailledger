/**
 * Pure track math shared by recording, saving and display. No React or Expo
 * imports so it can be unit-tested with plain Node (`npm test`).
 */

export type TrackPoint = {
  lat: number;
  lon: number;
  /** Elevation in meters above sea level, if the device reported one. */
  ele: number | null;
  /** Horizontal accuracy radius in meters, if known. */
  acc: number | null;
  /** Unix time in milliseconds. */
  t: number;
};

export type TrackStats = {
  distanceM: number;
  elevationGainM: number;
  elevationLossM: number;
  minElevationM: number | null;
  maxElevationM: number | null;
  durationMs: number;
};

/** Must match the threshold in the database trigger trails_compute_stats(). */
export const ELEVATION_NOISE_THRESHOLD_M = 3;

/** Fixes worse than this are dropped while recording. */
export const MAX_ACCEPTED_ACCURACY_M = 35;

/** A new point must be at least this far from the last kept one. */
export const MIN_POINT_SPACING_M = 4;

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in meters. */
export function distanceBetween(a: Pick<TrackPoint, 'lat' | 'lon'>, b: Pick<TrackPoint, 'lat' | 'lon'>) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Decides whether a new GPS fix should be added to the track: drops inaccurate
 * fixes and ones that haven't moved meaningfully (standing still makes GPS
 * wander, which would otherwise add phantom distance).
 */
export function shouldKeepPoint(candidate: TrackPoint, last: TrackPoint | undefined): boolean {
  if (candidate.acc != null && candidate.acc > MAX_ACCEPTED_ACCURACY_M) return false;
  if (!last) return true;
  if (candidate.t <= last.t) return false;
  const moved = distanceBetween(last, candidate);
  const tolerance = Math.max(MIN_POINT_SPACING_M, (candidate.acc ?? 0) * 0.5);
  return moved >= tolerance;
}

/** Filters a batch of new fixes against the last kept point. */
export function filterNewPoints(incoming: TrackPoint[], last: TrackPoint | undefined): TrackPoint[] {
  const kept: TrackPoint[] = [];
  let previous = last;
  for (const point of [...incoming].sort((a, b) => a.t - b.t)) {
    if (shouldKeepPoint(point, previous)) {
      kept.push(point);
      previous = point;
    }
  }
  return kept;
}

/**
 * Median-smooths elevations to knock out single-fix GPS altitude spikes.
 * Missing elevations are filled from the nearest known neighbor.
 */
export function smoothElevations(points: TrackPoint[], window = 5): (number | null)[] {
  const raw = points.map((p) => p.ele);
  const filled = fillGaps(raw);
  if (filled.every((e) => e == null)) return filled;
  const half = Math.floor(window / 2);
  return filled.map((_, i) => {
    // Shrink the window symmetrically near the ends so it always has an odd
    // number of points; the first and last points keep their own elevation.
    const reach = Math.min(half, i, filled.length - 1 - i);
    const slice = filled
      .slice(i - reach, i + reach + 1)
      .filter((e): e is number => e != null)
      .sort((a, b) => a - b);
    return slice[Math.floor(slice.length / 2)];
  });
}

function fillGaps(values: (number | null)[]): (number | null)[] {
  const out = [...values];
  let lastKnown: number | null = null;
  for (let i = 0; i < out.length; i++) {
    if (out[i] != null) lastKnown = out[i];
    else out[i] = lastKnown;
  }
  // Leading gaps: back-fill from the first known value.
  const firstKnown = out.find((v) => v != null) ?? null;
  for (let i = 0; i < out.length && out[i] == null; i++) out[i] = firstKnown;
  return out;
}

/** Climb and descent, ignoring changes smaller than the noise threshold. */
export function elevationChange(elevations: (number | null)[]) {
  let gain = 0;
  let loss = 0;
  let anchor: number | null = null;
  for (const z of elevations) {
    if (z == null) continue;
    if (anchor == null) {
      anchor = z;
    } else if (z - anchor >= ELEVATION_NOISE_THRESHOLD_M) {
      gain += z - anchor;
      anchor = z;
    } else if (anchor - z >= ELEVATION_NOISE_THRESHOLD_M) {
      loss += anchor - z;
      anchor = z;
    }
  }
  return { gain, loss };
}

export function trackStats(points: TrackPoint[]): TrackStats {
  let distanceM = 0;
  for (let i = 1; i < points.length; i++) distanceM += distanceBetween(points[i - 1], points[i]);

  const elevations = smoothElevations(points);
  const known = elevations.filter((e): e is number => e != null);
  const { gain, loss } = elevationChange(elevations);

  return {
    distanceM,
    elevationGainM: gain,
    elevationLossM: loss,
    minElevationM: known.length ? Math.min(...known) : null,
    maxElevationM: known.length ? Math.max(...known) : null,
    durationMs: points.length > 1 ? points[points.length - 1].t - points[0].t : 0,
  };
}

/** Points for an elevation profile chart: distance along the trail vs smoothed elevation. */
export function elevationProfile(points: TrackPoint[]): { distanceM: number; elevationM: number }[] {
  const elevations = smoothElevations(points);
  const profile: { distanceM: number; elevationM: number }[] = [];
  let distanceM = 0;
  points.forEach((point, i) => {
    if (i > 0) distanceM += distanceBetween(points[i - 1], point);
    const elevationM = elevations[i];
    if (elevationM != null) profile.push({ distanceM, elevationM });
  });
  return profile;
}

/** [west, south, east, north] around the points, or null if there are none. */
export function boundsOf(points: Pick<TrackPoint, 'lat' | 'lon'>[]): [number, number, number, number] | null {
  if (!points.length) return null;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lat, lon } of points) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}

/** GeoJSON LineString ([lon, lat] order) for drawing on the map. */
export function toLineString(points: TrackPoint[]): GeoJSON.LineString {
  return { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) };
}

/**
 * EWKT for the database's LineStringZ column, with smoothed elevations.
 * Points without any elevation are stored at 0.
 */
export function toLineStringZEwkt(points: TrackPoint[]): string {
  const elevations = smoothElevations(points);
  const coords = points
    .map((p, i) => `${p.lon.toFixed(7)} ${p.lat.toFixed(7)} ${(elevations[i] ?? 0).toFixed(1)}`)
    .join(', ');
  return `SRID=4326;LINESTRING Z (${coords})`;
}

// ---------------------------------------------------------------------------
// Display (the neighbors are in the US, so imperial units)
// ---------------------------------------------------------------------------

const M_PER_MILE = 1609.344;
const FT_PER_M = 3.28084;

export function formatDistance(meters: number): string {
  const miles = meters / M_PER_MILE;
  if (miles < 0.1) return `${Math.round(meters * FT_PER_M)} ft`;
  return `${miles.toFixed(miles < 10 ? 2 : 1)} mi`;
}

export function formatElevation(meters: number | null): string {
  return meters == null ? '–' : `${Math.round(meters * FT_PER_M).toLocaleString('en-US')} ft`;
}

export function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    const seconds = Math.floor((ms % 60_000) / 1000);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export const metersToFeet = (m: number) => m * FT_PER_M;
export const metersToMiles = (m: number) => m / M_PER_MILE;

/** The point closest to `target`, and how far away it is in meters. */
export function nearestPoint<T extends Pick<TrackPoint, 'lat' | 'lon'>>(
  points: T[],
  target: Pick<TrackPoint, 'lat' | 'lon'>,
): { point: T; distanceM: number } | null {
  let best: { point: T; distanceM: number } | null = null;
  for (const point of points) {
    const distanceM = distanceBetween(point, target);
    if (!best || distanceM < best.distanceM) best = { point, distanceM };
  }
  return best;
}

/** EWKT for the database's PointZ columns (note and photo locations). */
export function toPointZEwkt(p: { lat: number; lon: number; ele: number | null }): string {
  return `SRID=4326;POINT Z (${p.lon.toFixed(7)} ${p.lat.toFixed(7)} ${(p.ele ?? 0).toFixed(1)})`;
}
