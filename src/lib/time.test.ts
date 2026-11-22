import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addDays, formatDay, localDay, timeAgo } from './time.ts';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

describe('timeAgo', () => {
  it('uses short relative times for the last week', () => {
    assert.equal(timeAgo(ago(10), NOW), 'just now');
    assert.equal(timeAgo(ago(5 * 60), NOW), '5m ago');
    assert.equal(timeAgo(ago(3 * 3600), NOW), '3h ago');
    assert.equal(timeAgo(ago(2 * 86400), NOW), '2d ago');
  });

  it('treats slightly-future times (clock skew) as just now', () => {
    assert.equal(timeAgo(ago(-30), NOW), 'just now');
  });

  it('falls back to a date after a week', () => {
    const label = timeAgo(ago(30 * 86400), NOW);
    assert.match(label, /Oct/);
  });
});

describe('formatDay', () => {
  it('keeps the calendar day regardless of timezone', () => {
    assert.match(formatDay('2026-11-20'), /20/);
  });
});

describe('localDay and addDays', () => {
  it('formats the local calendar day', () => {
    assert.equal(localDay(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
  });

  it('crosses month and year ends', () => {
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-11-22', 0), '2026-11-22');
  });
});
