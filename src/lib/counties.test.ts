import assert from 'node:assert/strict';
import { test } from 'node:test';

import { WA_COUNTIES } from './counties.ts';

test('all 39 Washington counties, unique and sorted', () => {
  assert.equal(WA_COUNTIES.length, 39);
  assert.equal(new Set(WA_COUNTIES.map((c) => c.fips)).size, 39);
  const names = WA_COUNTIES.map((c) => c.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
});

test('every box is inside Washington and the right way round', () => {
  for (const { name, bounds: [w, s, e, n] } of WA_COUNTIES) {
    assert.ok(w < e && s < n, name);
    assert.ok(w > -125 && e < -116.8 && s > 45.5 && n < 49.1, name);
  }
});

test('Mason County (the default) contains Shelton and Lake Cushman', () => {
  const mason = WA_COUNTIES.find((c) => c.fips === '53045');
  assert.equal(mason?.name, 'Mason County');
  const [w, s, e, n] = mason!.bounds;
  for (const [lon, lat] of [
    [-123.1, 47.215], // Shelton
    [-123.25, 47.45], // Lake Cushman
  ]) {
    assert.ok(lon > w && lon < e && lat > s && lat < n);
  }
});
