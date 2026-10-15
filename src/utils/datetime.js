function padZero(num) {
  return num.toString().padStart(2, '0');
}

export function toLocalDateString(date = new Date()) {
  return `${date.getFullYear()}-${padZero(date.getMonth() + 1)}-${padZero(date.getDate())}`;
}

export function toLocaleDateString(date, locales, options = {}) {
  // Redmine date-only values are calendar dates, not instants in local time.
  return new Date(date).toLocaleDateString(locales, { timeZone: 'UTC', ...options });
}

export function makeUTCDate(year, month, day) {
  return new Date(Date.UTC(year, month, day));
}

export function splitMonthIntoWorkWeeks(year, month, currentDay) {
  const totalDays = makeUTCDate(year, month + 1, 0).getUTCDate();
  const cutoff = Math.min(currentDay, totalDays);
  const weekday = makeUTCDate(year, month, cutoff).getUTCDay();
  // Finish the current workweek, but never spill into the following month.
  const days = Math.min(totalDays, cutoff + (weekday >= 1 && weekday < 5 ? 5 - weekday : 0));
  const weeks = [];
  let currentWeek = [];

  for (let day = 1; day <= days; day++) {
    const date = makeUTCDate(year, month, day);
    const dayOfWeek = date.getUTCDay(); // Sunday = 0, Saturday = 6

    // skip weekends
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;

    currentWeek.push(date.toISOString().split('T')[0]);

    // Friday (5) ends a workweek
    if (dayOfWeek === 5 || day === days) {
      weeks.push(currentWeek.reverse());
      currentWeek = [];
    }
  }

  // The month/cutoff can end on a weekend, after the last weekday was added.
  if (currentWeek.length) weeks.push(currentWeek.reverse());
  return weeks.reverse();
}

export function getMonthRange(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || Number(value.slice(0, 4)) < 1000) {
    throw new Error('Choose a valid timesheet month.');
  }
  const [year, month] = value.split('-').map(Number);
  const days = makeUTCDate(year, month, 0).getUTCDate();
  return { from: `${value}-01`, to: `${value}-${padZero(days)}` };
}

export function getMonthCalendar(value, now = new Date()) {
  const { from, to } = getMonthRange(value);
  const [year, month] = value.split('-').map(Number);
  const totalDays = Number(to.slice(-2));
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth() + 1;
  const weeks = splitMonthIntoWorkWeeks(year, month - 1, isCurrentMonth ? now.getDate() : totalDays);
  // Only the chart is truncated. Fetching/exporting always uses the full range.
  return { from, to, weeks, totalDays };
}

export function getCurrentMonth() {
  const now = new Date();
  return {
    ...getMonthCalendar(`${now.getFullYear()}-${padZero(now.getMonth() + 1)}`),
    day: now.getDate(),
  };
}
