import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { describeWork, parseHours } from './work-types.ts';

describe('describeWork', () => {
  it('joins phrases and capitalizes the first', () => {
    assert.equal(describeWork(['blowdown', 'brushing']), 'Cleared blowdown, brushing');
    assert.equal(describeWork([]), 'Trail work');
  });
});

describe('parseHours', () => {
  it('reads blanks, decimals and comma decimals', () => {
    assert.equal(parseHours(''), null);
    assert.equal(parseHours(' 2 '), 2);
    assert.equal(parseHours('1,5'), 1.5);
    assert.equal(parseHours('2.333'), 2.33);
  });

  it('flags nonsense', () => {
    assert.ok(Number.isNaN(parseHours('abc')));
    assert.ok(Number.isNaN(parseHours('-1')));
    assert.ok(Number.isNaN(parseHours('20000')));
  });
});
