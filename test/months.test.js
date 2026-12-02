import test from 'node:test';
import assert from 'node:assert/strict';
import { monthKey, monthLabel, parseMonth, rangeLabel, shiftMonth } from '../src/utils/months.js';

test('shifting months crosses year boundaries in both directions', () => {
  assert.equal(shiftMonth('2026-11', 1), '2026-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-11', -12), '2025-11');
  assert.equal(shiftMonth('2026-11', 14), '2028-01');
  assert.deepEqual(parseMonth('2026-03'), { year: 2026, month: 3 });
  assert.equal(monthKey(2026, 3), '2026-03');
});

test('labels use long or short month names and compact ranges', () => {
  assert.equal(monthLabel('2026-11'), 'November 2026');
  assert.equal(monthLabel('2026-11', { short: true }), 'Nov 2026');
  assert.equal(rangeLabel('2026-11-23', '2026-11-27'), 'Nov 23 – 27');
  assert.equal(rangeLabel('2026-11-30', '2026-11-30'), 'Nov 30');
});
