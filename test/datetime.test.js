import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, getMonthCalendar, isWeekend, toLocalDateString, toLocaleDateString, weekSpan } from '../src/utils/datetime.js';

const today = new Date(2026, 9, 15, 12); // Local date, fixed so tests never depend on the clock.
const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

test('other months show all weekdays exactly once, with no weekends or out-of-month days', () => {
  for (const [month, totalDays, weekdays] of [['2026-09', 30, 22], ['2028-02', 29, 21], ['2026-02', 28, 20], ['2026-08', 31, 21]]) {
    const calendar = getMonthCalendar(month, today);
    const days = calendar.weeks.flat();
    assert.equal(days.length, weekdays);
    assert.equal(new Set(days).size, weekdays);
    assert.ok(days.every((day) => day.startsWith(month) && weekday(day) >= 1 && weekday(day) <= 5));
    assert.equal(calendar.totalDays, totalDays);
    assert.deepEqual(days, [...days].sort().reverse());
  }
});

test('current month ends at this workweek, including Friday but not future weeks', () => {
  const calendar = getMonthCalendar('2026-10', today);
  assert.deepEqual(calendar.weeks[0], ['2026-10-16', '2026-10-15', '2026-10-14', '2026-10-13', '2026-10-12']);
  assert.deepEqual(calendar.weeks.at(-1), ['2026-10-02', '2026-10-01']);
  assert.equal(calendar.weeks.length, 3);
  assert.equal(calendar.to, '2026-10-31'); // API/export still cover the entire selected month.
});

test('weekdays are clipped to the month boundary even when the current workweek continues next month', () => {
  const calendar = getMonthCalendar('2026-09', new Date(2026, 8, 30, 12));
  assert.deepEqual(calendar.weeks[0], ['2026-09-30', '2026-09-29', '2026-09-28']);
  assert.deepEqual(calendar.weeks.at(-1), ['2026-09-04', '2026-09-03', '2026-09-02', '2026-09-01']);
});

test('weekend cutoffs retain completed weeks, including months that start on a weekend', () => {
  for (const day of [16, 17, 18]) {
    assert.deepEqual(getMonthCalendar('2026-10', new Date(2026, 9, day, 12)).weeks[0],
      ['2026-10-16', '2026-10-15', '2026-10-14', '2026-10-13', '2026-10-12']);
  }
  assert.deepEqual(getMonthCalendar('2026-08', new Date(2026, 7, 1, 12)).weeks, []);
  assert.deepEqual(getMonthCalendar('2026-08', new Date(2026, 7, 2, 12)).weeks, []);
});

test('same month number in another year is not truncated as if it were the current month', () => {
  assert.equal(getMonthCalendar('2027-10', today).weeks.flat()[0], '2027-10-29');
});

test('local date keys use the local day even near midnight and year boundaries', () => {
  for (const hour of [0, 23]) {
    assert.equal(toLocalDateString(new Date(2026, 9, 15, hour, 5)), '2026-10-15');
    assert.equal(toLocalDateString(new Date(2026, 0, 1, hour, 5)), '2026-01-01');
    assert.equal(toLocalDateString(new Date(2026, 11, 31, hour, 5)), '2026-12-31');
  }
});

test('date-only labels do not shift to the previous day in negative UTC timezones', () => {
  assert.equal(toLocaleDateString('2026-09-01', 'en-GB'), '01/09/2026');
  assert.equal(toLocaleDateString('2026-09-01', 'en-US', { weekday: 'short' }), 'Tue');
});

test('workweek spans and weekend detection do not shift through a timezone', () => {
  assert.equal(addDays('2026-09-30', 1), '2026-10-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(isWeekend('2026-11-07'), true); // Saturday
  assert.equal(isWeekend('2026-11-08'), true); // Sunday
  assert.equal(isWeekend('2026-11-09'), false); // Monday
  // The calendar stores each week newest-day-first: [Friday ... Monday].
  assert.deepEqual(weekSpan(['2026-11-06', '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02']), {
    from: '2026-11-02',
    to: '2026-11-08',
  });
  // October 2026 starts on Thursday: the first week must still begin on Monday,
  // otherwise it would overlap the following week.
  assert.deepEqual(weekSpan(['2026-10-02', '2026-10-01']), { from: '2026-09-28', to: '2026-10-04' });
});
