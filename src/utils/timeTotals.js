import { addDays, isWeekend, weekSpan } from './datetime.js';

export const DEFAULT_DAILY_TARGET = 8;

/** Keep the configured daily target to a sane half-hour value between 0 and 24. */
export function sanitizeDailyTarget(value) {
  if (value == null || value === '') return DEFAULT_DAILY_TARGET;
  const target = Number(value);
  if (!Number.isFinite(target)) return DEFAULT_DAILY_TARGET;
  return Math.min(24, Math.max(0, Math.round(target * 2) / 2));
}

export function dayShortfall(hours, target) {
  return Math.max(0, (Number(target) || 0) - (Number(hours) || 0));
}

/**
 * Sum one workweek, weekends included, so the visible week totals add up to the
 * month total. The calendar still renders weekdays only; `weekend` lets the view
 * show the hidden hours instead of silently dropping them.
 */
export function weekSummary(perDay, week, { leadingFrom } = {}) {
  if (!week?.length) return { total: 0, weekend: [] };
  const { from, to } = weekSpan(week);
  // A month that starts on Saturday/Sunday owns days before the first rendered
  // week's Monday. They belong to that week, so the weeks still sum to the month.
  const start = leadingFrom && leadingFrom < from ? leadingFrom : from;
  let total = 0;
  const weekend = [];
  for (const [date, value] of Object.entries(perDay || {})) {
    if (date < start || date > to) continue;
    const hours = Number(value) || 0;
    total += hours;
    if (isWeekend(date)) weekend.push({ date, hours });
  }
  weekend.sort((a, b) => a.date.localeCompare(b.date));
  return { total, weekend };
}

/**
 * Hours still missing from the weekdays of one workweek. Only days strictly
 * before `today` count: today is still being filled and the future is not late.
 */
export function weekShortfall(perDay, week, { target, today }) {
  if (!week?.length || !(Number(target) > 0)) return 0;
  let missing = 0;
  for (const day of week) {
    if (day >= today) continue;
    missing += dayShortfall(perDay?.[day], target);
  }
  return Number(missing.toFixed(10));
}

/**
 * Hours the month should hold by now: the configured target on every weekday in
 * the month that is strictly before today. Used for the month strip.
 */
export function monthTarget(range, target, todayIso) {
  const hours = Number(target) || 0;
  if (hours <= 0 || !range?.from || !range?.to) return 0;
  let days = 0;
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    if (date >= todayIso) break;
    if (!isWeekend(date)) days += 1;
  }
  return Number((days * hours).toFixed(10));
}
