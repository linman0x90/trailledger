/**
 * Reads a trail out of a GPS device's file: GPX, TCX, KML, KMZ, FIT or
 * GeoJSON. Pure TypeScript (no React or Expo) so it runs in `npm test`.
 */
import { strFromU8, unzipSync } from 'fflate';

/** Same shape as TrackPoint in geo.ts (kept separate so this file stands alone in tests). */
export type ImportedPoint = { lat: number; lon: number; ele: number | null; acc: null; t: number };

export type ImportedTrail = {
  /** The track's own name, or the file's. */
  name: string;
  points: ImportedPoint[];
  /** Whether the file had times for its points (otherwise they're all the import time). */
  timed: boolean;
  format: GpsFormat;
};

export type GpsFormat = 'gpx' | 'tcx' | 'kml' | 'kmz' | 'fit' | 'geojson';

export const GPS_FILE_TYPES = 'GPX, KML, KMZ, TCX, FIT or GeoJSON';

/** Points closer than this to the last one kept are dropped (matches recording). */
const MIN_SPACING_M = 4;
/** More than this many points are thinned out evenly, to keep the trail quick to draw and share. */
const MAX_POINTS = 10_000;

export class GpsImportError extends Error {}

/** Reads the file's bytes into a trail. Throws GpsImportError with a readable message. */
export function parseGpsFile(fileName: string, bytes: Uint8Array, now = Date.now()): ImportedTrail {
  const format = detectFormat(fileName, bytes);
  if (!format) throw new GpsImportError(`That file isn’t one TrailLedger can read. Use a ${GPS_FILE_TYPES} file.`);
  const fallbackName = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').trim() || 'Imported trail';

  let parsed: { name: string | null; points: RawPoint[] };
  if (format === 'fit') parsed = parseFit(bytes);
  else if (format === 'kmz') parsed = parseKml(kmlFromKmz(bytes));
  else {
    const text = strFromU8(bytes).replace(/^﻿/, '');
    if (format === 'gpx') parsed = parseGpx(text);
    else if (format === 'tcx') parsed = parseTcx(text);
    else if (format === 'kml') parsed = parseKml(text);
    else parsed = parseGeoJson(text);
  }

  const valid = parsed.points.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180,
  );
  if (valid.length < 2) throw new GpsImportError('No track was found in that file (it needs at least two points).');

  const timed = valid.every((p) => p.t != null);
  const points = thin(
    valid.map((p) => ({
      lat: p.lat,
      lon: p.lon,
      ele: p.ele != null && Number.isFinite(p.ele) ? p.ele : null,
      acc: null,
      t: timed ? p.t! : now,
    })),
  );
  if (points.length < 2) throw new GpsImportError('The track in that file is too short to save.');

  return { name: (parsed.name?.trim() || fallbackName).slice(0, 120), points, timed, format };
}

export function detectFormat(fileName: string, bytes: Uint8Array): GpsFormat | null {
  if (bytes.length >= 12 && strFromU8(bytes.subarray(8, 12)) === '.FIT') return 'fit';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'kmz';
  const head = strFromU8(bytes.subarray(0, 2000)).replace(/^﻿/, '').trimStart();
  if (/<gpx[\s>]/i.test(head)) return 'gpx';
  if (/<TrainingCenterDatabase[\s>]/i.test(head)) return 'tcx';
  if (/<kml[\s>]/i.test(head)) return 'kml';
  if (head.startsWith('{')) return 'geojson';
  const ext = fileName.toLowerCase().match(/\.([a-z]+)$/)?.[1];
  if (ext === 'gpx' || ext === 'tcx' || ext === 'kml' || ext === 'kmz' || ext === 'fit') return ext;
  if (ext === 'geojson' || ext === 'json') return 'geojson';
  return null;
}

type RawPoint = { lat: number; lon: number; ele: number | null; t: number | null };

// ---------------------------------------------------------------------------
// XML formats (read with patterns: there's no XML parser in React Native)
// ---------------------------------------------------------------------------

/** Text of the first <tag> inside `xml`, entities decoded. Ignores namespace prefixes. */
function tagText(xml: string, tag: string): string | null {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i'));
  return m ? decodeXml(m[1]).trim() : null;
}

/** Every <tag ...>...</tag> (or self-closing <tag .../>) in `xml`: its attributes and inner text. */
function eachTag(xml: string, tag: string): { attrs: string; body: string }[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>)`, 'gi');
  return [...xml.matchAll(re)].map((m) => ({ attrs: m[1] ?? '', body: m[2] ?? '' }));
}

function attr(attrs: string, name: string): string | null {
  return attrs.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] ?? null;
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

const num = (s: string | null) => (s == null || s.trim() === '' ? null : Number(s));
const time = (s: string | null) => {
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
};

function parseGpx(xml: string) {
  const trk = eachTag(xml, 'trk');
  const rte = eachTag(xml, 'rte');
  // A recorded track if there is one, otherwise a planned route.
  const source = trk.length ? trk : rte;
  const pointTag = trk.length ? 'trkpt' : 'rtept';
  const points = source.flatMap(({ body }) =>
    eachTag(body, pointTag).map(({ attrs, body: pt }) => ({
      lat: Number(attr(attrs, 'lat')),
      lon: Number(attr(attrs, 'lon')),
      ele: num(tagText(pt, 'ele')),
      t: time(tagText(pt, 'time')),
    })),
  );
  // The track's own name, else the file's (in <metadata>); never a waypoint's.
  const name = (source[0] && tagText(withoutPoints(source[0].body), 'name')) || tagText(withoutPoints(xml), 'name');
  return { name, points };
}

/** Drops point elements, so a point's own <name> isn't taken for the track's. */
function withoutPoints(xml: string) {
  return xml.replace(/<(trkpt|rtept|wpt)\b[\s\S]*?(<\/\1>|\/>)/gi, '');
}

function parseTcx(xml: string) {
  const points = eachTag(xml, 'Trackpoint').flatMap(({ body }) => {
    const lat = num(tagText(body, 'LatitudeDegrees'));
    const lon = num(tagText(body, 'LongitudeDegrees'));
    // Points without a position (e.g. treadmill or a GPS dropout) are skipped.
    if (lat == null || lon == null) return [];
    return [{ lat, lon, ele: num(tagText(body, 'AltitudeMeters')), t: time(tagText(body, 'Time')) }];
  });
  const course = eachTag(xml, 'Course')[0];
  const name = course ? tagText(course.body.replace(/<Track\b[\s\S]*<\/Track>/i, ''), 'Name') : null;
  return { name, points };
}

function parseKml(xml: string) {
  const placemarks = eachTag(xml, 'Placemark');
  const points: RawPoint[] = [];
  let name: string | null = null;
  for (const { body } of placemarks) {
    const before = points.length;
    // A gx:Track: <when> times alongside <gx:coord> positions.
    const whens = eachTag(body, 'when').map((w) => time(decodeXml(w.body)));
    const coords = eachTag(body, 'coord');
    coords.forEach((c, i) => {
      const [lon, lat, ele] = decodeXml(c.body).trim().split(/\s+/).map(Number);
      points.push({ lat, lon, ele: ele ?? null, t: whens[i] ?? null });
    });
    // LineStrings (not Points, which are waypoints).
    for (const line of eachTag(body, 'LineString')) {
      const text = tagText(line.body, 'coordinates') ?? '';
      for (const tuple of text.split(/\s+/).filter(Boolean)) {
        const [lon, lat, ele] = tuple.split(',').map(Number);
        points.push({ lat, lon, ele: ele ?? null, t: null });
      }
    }
    if (points.length > before && name == null) name = tagText(body, 'name');
  }
  return { name: name ?? tagText(xml.replace(/<Placemark\b[\s\S]*<\/Placemark>/i, ''), 'name'), points };
}

function kmlFromKmz(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.kml') });
  } catch {
    throw new GpsImportError('That KMZ file couldn’t be opened.');
  }
  const names = Object.keys(files);
  const main = names.find((n) => n.toLowerCase() === 'doc.kml') ?? names[0];
  if (!main) throw new GpsImportError('That KMZ file has no KML inside.');
  return strFromU8(files[main]).replace(/^﻿/, '');
}

// ---------------------------------------------------------------------------
// GeoJSON
// ---------------------------------------------------------------------------

function parseGeoJson(text: string) {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GpsImportError('That GeoJSON file couldn’t be read.');
  }
  const points: RawPoint[] = [];
  let name: string | null = null;

  type Geo = { type?: string; coordinates?: unknown; geometries?: Geo[]; geometry?: Geo; features?: Geo[]; properties?: Record<string, unknown> };
  const addLine = (coords: unknown, times?: unknown) => {
    if (!Array.isArray(coords)) return;
    coords.forEach((c, i) => {
      if (!Array.isArray(c)) return;
      const t = Array.isArray(times) ? times[i] : undefined;
      points.push({
        lon: Number(c[0]),
        lat: Number(c[1]),
        ele: c.length > 2 ? Number(c[2]) : null,
        t: typeof t === 'string' ? time(t) : typeof t === 'number' ? t : null,
      });
    });
  };
  const visit = (g: Geo | undefined, props?: Record<string, unknown>) => {
    if (!g || typeof g !== 'object') return;
    const before = points.length;
    const times = props?.coordTimes ?? props?.times;
    if (g.type === 'FeatureCollection') g.features?.forEach((f) => visit(f));
    else if (g.type === 'Feature') visit(g.geometry, g.properties);
    else if (g.type === 'GeometryCollection') g.geometries?.forEach((x) => visit(x, props));
    else if (g.type === 'LineString') addLine(g.coordinates, times);
    else if (g.type === 'MultiLineString' && Array.isArray(g.coordinates))
      g.coordinates.forEach((line, i) => addLine(line, Array.isArray(times) ? times[i] : undefined));
    if (points.length > before && name == null && typeof props?.name === 'string') name = props.name;
  };
  visit(json as Geo);
  return { name, points };
}

// ---------------------------------------------------------------------------
// FIT (Garmin and most other watches and bike computers)
// ---------------------------------------------------------------------------

/** Seconds between the Unix epoch and FIT's (1989-12-31T00:00:00Z). */
const FIT_EPOCH_S = 631_065_600;
const SEMICIRCLE_TO_DEG = 180 / 2 ** 31;

type FitField = { num: number; size: number };
type FitDefinition = { global: number; little: boolean; fields: FitField[]; devSize: number };

function parseFit(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0];
  const dataSize = view.getUint32(4, true);
  const end = Math.min(headerSize + dataSize, bytes.length);
  const defs = new Map<number, FitDefinition>();
  const points: RawPoint[] = [];
  let lastTimestamp = 0;
  let pos = headerSize;

  try {
    while (pos < end) {
      const header = bytes[pos++];
      if (header & 0x80) {
        // Compressed timestamp header: a data message with a 5-bit time offset.
        const local = (header >> 5) & 0x03;
        const offset = header & 0x1f;
        lastTimestamp =
          offset >= (lastTimestamp & 0x1f)
            ? (lastTimestamp & ~0x1f) + offset
            : (lastTimestamp & ~0x1f) + offset + 0x20;
        pos = readFitData(view, pos, defs.get(local), lastTimestamp, points, (t) => (lastTimestamp = t));
      } else if (header & 0x40) {
        const local = header & 0x0f;
        const hasDev = (header & 0x20) !== 0;
        const little = bytes[pos + 1] === 0;
        const global = view.getUint16(pos + 2, little);
        const count = bytes[pos + 4];
        pos += 5;
        const fields: FitField[] = [];
        for (let i = 0; i < count; i++, pos += 3) fields.push({ num: bytes[pos], size: bytes[pos + 1] });
        let devSize = 0;
        if (hasDev) {
          const devCount = bytes[pos++];
          for (let i = 0; i < devCount; i++, pos += 3) devSize += bytes[pos + 1];
        }
        defs.set(local, { global, little, fields, devSize });
      } else {
        pos = readFitData(view, pos, defs.get(header & 0x0f), null, points, (t) => (lastTimestamp = t));
      }
    }
  } catch (e) {
    if (e instanceof GpsImportError) throw e;
    // A cut-off file: keep what was read before the break.
    if (!points.length) throw new GpsImportError('That FIT file couldn’t be read.');
  }
  return { name: null, points };
}

function readFitData(
  view: DataView,
  start: number,
  def: FitDefinition | undefined,
  compressedTime: number | null,
  points: RawPoint[],
  setTimestamp: (t: number) => void,
): number {
  if (!def) throw new GpsImportError('That FIT file couldn’t be read.');
  let pos = start;
  let lat: number | null = null;
  let lon: number | null = null;
  let alt: number | null = null;
  let enhancedAlt: number | null = null;
  let ts: number | null = compressedTime;
  for (const f of def.fields) {
    if (f.size === 4 && (f.num === 253 || (def.global === 20 && (f.num === 0 || f.num === 1 || f.num === 78)))) {
      if (f.num === 253) {
        const v = view.getUint32(pos, def.little);
        if (v !== 0xffffffff) {
          ts = v;
          setTimestamp(v);
        }
      } else if (f.num === 78) {
        const v = view.getUint32(pos, def.little);
        if (v !== 0xffffffff) enhancedAlt = v / 5 - 500;
      } else {
        const v = view.getInt32(pos, def.little);
        if (v !== 0x7fffffff) {
          if (f.num === 0) lat = v * SEMICIRCLE_TO_DEG;
          else lon = v * SEMICIRCLE_TO_DEG;
        }
      }
    } else if (def.global === 20 && f.num === 2 && f.size === 2) {
      const v = view.getUint16(pos, def.little);
      if (v !== 0xffff) alt = v / 5 - 500;
    }
    pos += f.size;
  }
  pos += def.devSize;
  if (pos > view.byteLength) throw new RangeError('cut off');
  // Record messages (global number 20) carry the positions.
  if (def.global === 20 && lat != null && lon != null) {
    points.push({ lat, lon, ele: enhancedAlt ?? alt, t: ts != null ? (ts + FIT_EPOCH_S) * 1000 : null });
  }
  return pos;
}

// ---------------------------------------------------------------------------

function distanceM(a: ImportedPoint, b: ImportedPoint) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Drops points bunched up within a few meters (e.g. standing still), then caps the count. */
function thin(points: ImportedPoint[]): ImportedPoint[] {
  const kept: ImportedPoint[] = [];
  for (const p of points) {
    const last = kept.at(-1);
    if (!last || distanceM(last, p) >= MIN_SPACING_M) kept.push(p);
  }
  // Keep the true end of the line.
  const end = points.at(-1)!;
  if (kept.at(-1) !== end && kept.length > 1) kept[kept.length - 1] = end;
  if (kept.length <= MAX_POINTS) return kept;
  const step = (kept.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => kept[Math.round(i * step)]);
}
