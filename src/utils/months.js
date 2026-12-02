// Month math for the Time toolbar. Values are `YYYY-MM` strings; nothing here
// goes through a local timezone, so no month can shift by a day.

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function parseMonth(value) {
  const [year, month] = String(value).split('-').map(Number);
  return { year, month };
}

export function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function shiftMonth(value, delta) {
  const { year, month } = parseMonth(value);
  const index = year * 12 + (month - 1) + delta;
  return monthKey(Math.floor(index / 12), (index % 12) + 1);
}

export function monthLabel(value, { short = false } = {}) {
  const { year, month } = parseMonth(value);
  return `${(short ? MONTHS : MONTH_NAMES)[month - 1]} ${year}`;
}

/** `Nov 23 – 27`, or `Nov 30` for a single-day span. */
export function rangeLabel(from, to) {
  const start = parseMonth(from.slice(0, 7));
  const startDay = Number(from.slice(8, 10));
  const endDay = Number(to.slice(8, 10));
  if (from === to) return `${MONTHS[start.month - 1]} ${startDay}`;
  return `${MONTHS[start.month - 1]} ${startDay} – ${endDay}`;
}
