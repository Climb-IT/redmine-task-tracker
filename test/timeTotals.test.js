import test from 'node:test';
import assert from 'node:assert/strict';
import { dayShortfall, sanitizeDailyTarget, weekShortfall, weekSummary } from '../src/utils/timeTotals.js';

// Newest-day-first, as the calendar stores them.
const week = ['2026-11-06', '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02'];

test('week totals include hidden weekend hours so weeks add up to the month total', () => {
  const perDay = {
    '2026-11-02': 8, '2026-11-03': 7.5, '2026-11-04': 8,
    '2026-11-05': 6, '2026-11-06': 8,
    '2026-11-07': 2, '2026-11-08': 3, // Saturday and Sunday
    '2026-11-10': 8, // next week, must not leak in
  };
  const summary = weekSummary(perDay, week);
  assert.equal(summary.total, 42.5); // 37.5 weekday + 5 weekend, next week excluded
  assert.deepEqual(summary.weekend, [{ date: '2026-11-07', hours: 2 }, { date: '2026-11-08', hours: 3 }]);
  const weekdayOnly = Object.fromEntries(Object.entries(perDay).filter(([day]) => !['2026-11-07', '2026-11-08'].includes(day)));
  assert.equal(weekSummary(weekdayOnly, week).total, 37.5); // no weekend, no leak
  assert.deepEqual(weekSummary(weekdayOnly, week).weekend, []);
});

test('adjacent weeks never count the same day, even when a month starts mid-week', () => {
  // October 2026 starts on Thursday, so its first week holds only Thu and Fri.
  const firstWeek = ['2026-10-02', '2026-10-01'];
  const secondWeek = ['2026-10-09', '2026-10-08', '2026-10-07', '2026-10-06', '2026-10-05'];
  const perDay = { '2026-10-01': 4, '2026-10-02': 5, '2026-10-04': 3, '2026-10-05': 2 };
  assert.equal(weekSummary(perDay, firstWeek).total, 12); // Thu+Fri+Sunday
  assert.equal(weekSummary(perDay, secondWeek).total, 2); // only Monday the 5th
  assert.deepEqual(weekSummary(perDay, firstWeek).weekend, [{ date: '2026-10-04', hours: 3 }]);

  // A month starting on Sunday owns that day through the leading-day clamp.
  assert.equal(weekSummary({ '2026-11-01': 6 }, week, { leadingFrom: '2026-11-01' }).total, 6);
  assert.deepEqual(
    weekSummary({ '2026-11-01': 6 }, week, { leadingFrom: '2026-11-01' }).weekend,
    [{ date: '2026-11-01', hours: 6 }],
  );
  assert.equal(weekSummary({ '2026-11-01': 6 }, week).total, 0); // without the clamp
  assert.deepEqual(weekSummary({}, week), { total: 0, weekend: [] });
  assert.deepEqual(weekSummary({ '2026-11-02': 1 }, []), { total: 0, weekend: [] });
});

test('daily target sanitising keeps a usable half-hour value', () => {
  assert.equal(sanitizeDailyTarget(undefined), 8);
  assert.equal(sanitizeDailyTarget(''), 8);
  assert.equal(sanitizeDailyTarget('nope'), 8);
  assert.equal(sanitizeDailyTarget(-3), 0);
  assert.equal(sanitizeDailyTarget(40), 24);
  assert.equal(sanitizeDailyTarget('7.3'), 7.5);
});

test('weekly shortfall only counts weekdays before today', () => {
  const perDay = {
    '2026-11-02': 8, '2026-11-03': 6, '2026-11-04': 0, '2026-11-05': 8, '2026-11-06': 8,
    '2026-11-09': 0, '2026-11-07': 3, // next Monday and a Saturday
  };
  assert.equal(dayShortfall(6, 8), 2);
  assert.equal(dayShortfall(9, 8), 0);
  // All weekdays are past: 2 missing on Tuesday, 8 on Wednesday.
  assert.equal(weekShortfall(perDay, week, { target: 8, today: '2026-11-30' }), 10);
  // Mid-week: today is still being filled, later days are not late yet.
  assert.equal(weekShortfall(perDay, week, { target: 8, today: '2026-11-04' }), 2);
  assert.equal(weekShortfall(perDay, week, { target: 8, today: '2026-11-05' }), 10);
  assert.equal(weekShortfall(perDay, week, { target: 8, today: '2026-11-03' }), 0);
  // Nothing is missing when the reminder is off or the week is empty.
  assert.equal(weekShortfall(perDay, week, { target: 0, today: '2026-11-30' }), 0);
  assert.equal(weekShortfall(perDay, [], { target: 8, today: '2026-11-30' }), 0);
});
