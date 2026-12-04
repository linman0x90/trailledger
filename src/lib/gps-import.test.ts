import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { strToU8, zipSync } from 'fflate';

import { detectFormat, GpsImportError, parseGpsFile } from './gps-import.ts';

const NOW = Date.UTC(2026, 11, 4);
const bytes = (s: string) => strToU8(s);
const near = (actual: number | null | undefined, expected: number, tol = 1e-6) =>
  assert.ok(actual != null && Math.abs(actual - expected) < tol, `${actual} ≉ ${expected}`);

// Three points about 110 m apart heading north.
const PTS = [
  { lat: 47.3, lon: -123.2, ele: 100, time: '2026-11-20T10:00:00Z' },
  { lat: 47.301, lon: -123.2, ele: 110, time: '2026-11-20T10:01:00Z' },
  { lat: 47.302, lon: -123.2, ele: 125.5, time: '2026-11-20T10:02:00Z' },
];

function checkPoints(points: { lat: number; lon: number; ele: number | null; t: number }[], timed = true) {
  assert.equal(points.length, 3);
  PTS.forEach((p, i) => {
    near(points[i].lat, p.lat, 1e-6);
    near(points[i].lon, p.lon, 1e-6);
    near(points[i].ele, p.ele, 0.3);
    assert.equal(points[i].t, timed ? Date.parse(p.time) : NOW);
  });
}

describe('GPX', () => {
  it('reads a track with its name, heights and times', () => {
    const gpx = `<?xml version="1.0"?>
<gpx version="1.1" creator="Garmin" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>File name</name></metadata>
  <wpt lat="1" lon="1"><name>Trailhead</name></wpt>
  <trk><name>Lake &amp; Ridge loop</name><trkseg>
    ${PTS.map((p) => `<trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${p.time}</time><name>pt</name></trkpt>`).join('\n')}
  </trkseg></trk>
</gpx>`;
    const trail = parseGpsFile('track.gpx', bytes(gpx), NOW);
    assert.equal(trail.format, 'gpx');
    assert.equal(trail.name, 'Lake & Ridge loop');
    assert.equal(trail.timed, true);
    checkPoints(trail.points);
  });

  it('falls back to a route, then to the file name', () => {
    const gpx = `<gpx><rte>${PTS.map((p) => `<rtept lon='${p.lon}' lat='${p.lat}'><ele>${p.ele}</ele></rtept>`).join('')}</rte></gpx>`;
    const trail = parseGpsFile('C:\\Downloads\\Morning hike.gpx', bytes(gpx), NOW);
    assert.equal(trail.name, 'Morning hike');
    assert.equal(trail.timed, false);
    checkPoints(trail.points, false);
  });
});

describe('TCX', () => {
  it('reads trackpoints and skips ones without a position', () => {
    const tcx = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
 <Courses><Course><Name>Course A</Name><Track>
  <Trackpoint><Time>2026-11-20T09:59:00Z</Time><HeartRateBpm><Value>90</Value></HeartRateBpm></Trackpoint>
  ${PTS.map((p) => `<Trackpoint><Time>${p.time}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lon}</LongitudeDegrees></Position><AltitudeMeters>${p.ele}</AltitudeMeters></Trackpoint>`).join('')}
 </Track></Course></Courses>
</TrainingCenterDatabase>`;
    const trail = parseGpsFile('x.tcx', bytes(tcx), NOW);
    assert.equal(trail.format, 'tcx');
    assert.equal(trail.name, 'Course A');
    checkPoints(trail.points);
  });
});

const lineKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Doc</name>
  <Placemark><name>Parking</name><Point><coordinates>-123,47,0</coordinates></Point></Placemark>
  <Placemark><name>Ridge line</name><LineString><coordinates>
    ${PTS.map((p) => `${p.lon},${p.lat},${p.ele}`).join(' \n ')}
  </coordinates></LineString></Placemark>
</Document></kml>`;

describe('KML and KMZ', () => {
  it('reads a LineString, ignoring waypoints', () => {
    const trail = parseGpsFile('a.kml', bytes(lineKml), NOW);
    assert.equal(trail.format, 'kml');
    assert.equal(trail.name, 'Ridge line');
    checkPoints(trail.points, false);
  });

  it('reads a gx:Track with times', () => {
    const kml = `<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><Placemark><name>Tracked</name><gx:Track>
      ${PTS.map((p) => `<when>${p.time}</when>`).join('')}
      ${PTS.map((p) => `<gx:coord>${p.lon} ${p.lat} ${p.ele}</gx:coord>`).join('')}
    </gx:Track></Placemark></kml>`;
    const trail = parseGpsFile('b.kml', bytes(kml), NOW);
    assert.equal(trail.name, 'Tracked');
    checkPoints(trail.points);
  });

  it('opens the KML inside a KMZ', () => {
    const kmz = zipSync({ 'files/icon.png': new Uint8Array([1, 2, 3]), 'doc.kml': strToU8(lineKml) });
    const trail = parseGpsFile('c.kmz', kmz, NOW);
    assert.equal(trail.format, 'kmz');
    assert.equal(trail.name, 'Ridge line');
    checkPoints(trail.points, false);
  });
});

describe('GeoJSON', () => {
  it('reads a LineString feature with coordinate times', () => {
    const geo = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Spot' }, geometry: { type: 'Point', coordinates: [0, 0] } },
        {
          type: 'Feature',
          properties: { name: 'Geo trail', coordTimes: PTS.map((p) => p.time) },
          geometry: { type: 'LineString', coordinates: PTS.map((p) => [p.lon, p.lat, p.ele]) },
        },
      ],
    };
    const trail = parseGpsFile('d.geojson', bytes(JSON.stringify(geo)), NOW);
    assert.equal(trail.format, 'geojson');
    assert.equal(trail.name, 'Geo trail');
    checkPoints(trail.points);
  });
});

/** A small FIT file: a file_id message, then record messages (one with a compressed timestamp). */
function fitFile() {
  const body: number[] = [];
  const u8 = (v: number) => body.push(v & 0xff);
  const u16 = (v: number) => {
    u8(v);
    u8(v >> 8);
  };
  const u32 = (v: number) => {
    u16(v & 0xffff);
    u16(v >>> 16);
  };
  const fitTime = (iso: string) => Date.parse(iso) / 1000 - 631_065_600;
  const semi = (deg: number) => Math.round((deg * 2 ** 31) / 180);

  // Definition, local 0: file_id (global 0) with type (field 0, 1 byte).
  u8(0x40); u8(0); u8(0); u16(0); u8(1); u8(0); u8(1); u8(0);
  u8(0x00); u8(4);
  // Definition, local 1: record (global 20): timestamp, lat, long, altitude, plus one developer field.
  u8(0x61); u8(0); u8(0); u16(20); u8(4);
  u8(253); u8(4); u8(0x86); u8(0); u8(4); u8(0x85); u8(1); u8(4); u8(0x85); u8(2); u8(2); u8(0x84);
  u8(1); u8(0); u8(2); u8(0);
  for (const p of PTS.slice(0, 2)) {
    u8(0x01); u32(fitTime(p.time)); u32(semi(p.lat)); u32(semi(p.lon)); u16(Math.round((p.ele + 500) * 5)); u16(0);
  }
  const last = PTS[2];
  const t = fitTime(last.time);
  // A record with no position (skipped) 10 s before the last point: compressed times only span < 32 s.
  u8(0x01); u32(t - 10); u32(0x7fffffff); u32(0x7fffffff); u16(0xffff); u16(0);
  // Definition, local 2: record without a timestamp, for the compressed-time point.
  u8(0x42); u8(0); u8(0); u16(20); u8(3);
  u8(0); u8(4); u8(0x85); u8(1); u8(4); u8(0x85); u8(78); u8(4); u8(0x86);
  u8(0x80 | (2 << 5) | (t & 0x1f)); u32(semi(last.lat)); u32(semi(last.lon)); u32(Math.round((last.ele + 500) * 5));

  const header = [14, 0x20, 0, 0, ...[0, 1, 2, 3].map((i) => (body.length >> (8 * i)) & 0xff), ...strToU8('.FIT'), 0, 0];
  return new Uint8Array([...header, ...body, 0, 0]);
}

describe('FIT', () => {
  it('reads record positions, heights and times, including compressed timestamps', () => {
    const trail = parseGpsFile('Activity.fit', fitFile(), NOW);
    assert.equal(trail.format, 'fit');
    assert.equal(trail.name, 'Activity');
    checkPoints(trail.points);
  });
});

describe('errors and clean-up', () => {
  it('rejects files it can’t read', () => {
    assert.throws(() => parseGpsFile('notes.txt', bytes('hello'), NOW), GpsImportError);
    assert.throws(() => parseGpsFile('one.gpx', bytes('<gpx><trk><trkpt lat="1" lon="1"/></trk></gpx>'), NOW), /two points/);
    assert.throws(() => parseGpsFile('bad.kmz', new Uint8Array([0x50, 0x4b, 9, 9]), NOW), GpsImportError);
  });

  it('detects the format from the contents before the name', () => {
    assert.equal(detectFormat('track.xml', bytes('\uFEFF<?xml version="1.0"?>\n<gpx>')), 'gpx');
    assert.equal(detectFormat('route.json', bytes('{"type":"LineString"}')), 'geojson');
  });

  it('drops points bunched within a few meters and caps very long tracks', () => {
    const pts = Array.from({ length: 30_000 }, (_, i) => `<trkpt lat="${47 + i * 0.0001}" lon="-123"/>`);
    // A cluster of points standing still at the start.
    pts.unshift('<trkpt lat="47" lon="-123"/>', '<trkpt lat="47.000001" lon="-123"/>');
    const trail = parseGpsFile('long.gpx', bytes(`<gpx><trk><trkseg>${pts.join('')}</trkseg></trk></gpx>`), NOW);
    assert.equal(trail.points.length, 10_000);
    near(trail.points[0].lat, 47);
    near(trail.points.at(-1)!.lat, 47 + 29_999 * 0.0001);
  });
});
