import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { gpsFromExif, parseExifDate, parseExifNumber } from './exif.ts';

const near = (actual: number | null | undefined, expected: number) =>
  assert.ok(actual != null && Math.abs(actual - expected) < 1e-6, `${actual} ≉ ${expected}`);

describe('parseExifNumber', () => {
  it('reads numbers, rationals and degree/minute/second triples', () => {
    assert.equal(parseExifNumber(12.5), 12.5);
    assert.equal(parseExifNumber('123/2'), 61.5);
    assert.equal(parseExifNumber('47'), 47);
    near(parseExifNumber('47/1,12/1,3000/100'), 47 + 12 / 60 + 30 / 3600);
    near(parseExifNumber([47, 12, 30]), 47 + 12 / 60 + 30 / 3600);
  });

  it('rejects junk', () => {
    assert.equal(parseExifNumber('1/0'), null);
    assert.equal(parseExifNumber(''), null);
    assert.equal(parseExifNumber(undefined), null);
    assert.equal(parseExifNumber('abc'), null);
  });
});

describe('gpsFromExif', () => {
  it('reads the iOS {GPS} dictionary', () => {
    const gps = gpsFromExif({
      '{GPS}': { Latitude: 47.25, LatitudeRef: 'N', Longitude: 123.1, LongitudeRef: 'W', Altitude: 150, AltitudeRef: 0 },
      '{Exif}': { DateTimeOriginal: '2026:11:20 14:03:22' },
    });
    assert.deepEqual(
      { lat: gps?.lat, lon: gps?.lon, ele: gps?.ele },
      { lat: 47.25, lon: -123.1, ele: 150 },
    );
    assert.equal(gps?.takenAt, new Date(2026, 10, 20, 14, 3, 22).getTime());
  });

  it('reads flat Android tags given as rationals', () => {
    const gps = gpsFromExif({
      GPSLatitude: '47/1,15/1,0/1',
      GPSLatitudeRef: 'N',
      GPSLongitude: '123/1,6/1,0/1',
      GPSLongitudeRef: 'W',
      GPSAltitude: '3000/10',
      GPSAltitudeRef: '0',
    });
    near(gps?.lat, 47.25);
    near(gps?.lon, -123.1);
    assert.equal(gps?.ele, 300);
  });

  it('does not flip a longitude that is already negative', () => {
    near(gpsFromExif({ GPSLatitude: 47.25, GPSLongitude: -123.1, GPSLongitudeRef: 'W' })?.lon, -123.1);
  });

  it('reads exifr output on the web', () => {
    const when = new Date('2026-11-20T22:03:22Z');
    const gps = gpsFromExif({ latitude: 47.25, longitude: -123.1, GPSAltitude: 12, DateTimeOriginal: when });
    assert.deepEqual(gps, { lat: 47.25, lon: -123.1, ele: 12, takenAt: when.getTime() });
  });

  it('treats below-sea-level and missing data correctly', () => {
    assert.equal(gpsFromExif({ GPSLatitude: 1, GPSLongitude: 1, GPSAltitude: 5, GPSAltitudeRef: 1 })?.ele, -5);
    assert.equal(gpsFromExif({ GPSLatitude: 0, GPSLongitude: 0 }), null);
    assert.equal(gpsFromExif({ Make: 'Apple' }), null);
    assert.equal(gpsFromExif(null), null);
  });
});

describe('parseExifDate', () => {
  it('returns null for unreadable dates', () => {
    assert.equal(parseExifDate('0000:00:00 00:00:00'), null);
    assert.equal(parseExifDate('not a date'), null);
  });
});
