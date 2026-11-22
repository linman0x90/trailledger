/**
 * Reads where and when a photo was taken from its EXIF data. The data comes in
 * three shapes: iOS (nested "{GPS}" dictionary), Android (flat GPS* tags, often
 * as "num/den" strings) and exifr on the web (signed decimal latitude/longitude).
 * Pure functions so they can be unit-tested with plain Node (`npm test`).
 */

export type PhotoGps = {
  lat: number;
  lon: number;
  /** Meters above sea level, if recorded. */
  ele: number | null;
  /** Unix time in milliseconds, if recorded. */
  takenAt: number | null;
};

type Exif = Record<string, unknown>;

/** A number, "num/den", "d,m,s" rationals, a numeric string or a [d, m, s] array. */
export function parseExifNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    const parts = value.map(parseExifNumber);
    if (!parts.length || parts.some((p) => p == null)) return null;
    const [d, m = 0, s = 0] = parts as number[];
    return d + m / 60 + s / 3600;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.includes(',')) return parseExifNumber(text.split(','));
  if (text.includes('/')) {
    const [num, den] = text.split('/').map(Number);
    return Number.isFinite(num) && Number.isFinite(den) && den !== 0 ? num / den : null;
  }
  const n = Number(text);
  return text !== '' && Number.isFinite(n) ? n : null;
}

function signed(value: unknown, ref: unknown, negativeRef: string): number | null {
  const n = parseExifNumber(value);
  if (n == null) return null;
  const negative = typeof ref === 'string' && ref.trim().toUpperCase().startsWith(negativeRef);
  return negative && n > 0 ? -n : n;
}

/** "2026:11:20 14:03:22" (camera local time), a Date, or an ISO string. */
export function parseExifDate(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value.trim());
  if (m) {
    const [, y, mo, d, h, mi, s] = m.map(Number);
    // Cameras with an unset clock write zeros.
    if (y < 1990) return null;
    const t = new Date(y, mo - 1, d, h, mi, s).getTime();
    return Number.isNaN(t) ? null : t;
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

export function gpsFromExif(exif: Exif | null | undefined): PhotoGps | null {
  if (!exif || typeof exif !== 'object') return null;
  const ios = (exif['{GPS}'] ?? null) as Exif | null;
  const iosExif = (exif['{Exif}'] ?? null) as Exif | null;

  let lat: number | null;
  let lon: number | null;
  let ele: number | null;
  let altRef: unknown;
  if (ios) {
    lat = signed(ios.Latitude, ios.LatitudeRef, 'S');
    lon = signed(ios.Longitude, ios.LongitudeRef, 'W');
    ele = parseExifNumber(ios.Altitude);
    altRef = ios.AltitudeRef;
  } else if (typeof exif.latitude === 'number' && typeof exif.longitude === 'number') {
    lat = exif.latitude;
    lon = exif.longitude;
    ele = parseExifNumber(exif.GPSAltitude);
    altRef = exif.GPSAltitudeRef;
  } else {
    lat = signed(exif.GPSLatitude, exif.GPSLatitudeRef, 'S');
    lon = signed(exif.GPSLongitude, exif.GPSLongitudeRef, 'W');
    ele = parseExifNumber(exif.GPSAltitude);
    altRef = exif.GPSAltitudeRef;
  }

  if (lat == null || lon == null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  // AltitudeRef 1 means below sea level.
  if (ele != null && (altRef === 1 || altRef === '1')) ele = -Math.abs(ele);

  const takenAt = parseExifDate(iosExif?.DateTimeOriginal ?? exif.DateTimeOriginal ?? exif.DateTime);
  return { lat, lon, ele, takenAt };
}
