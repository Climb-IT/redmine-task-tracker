import { createMemo, Show } from 'solid-js';
import { For } from 'solid-js/web';
import Section from '@/ui/Section';
import { toLocaleDateString } from '@/utils';
import useStore from '@/store';
import { Tooltip } from '@/ui';
import { getMonthCalendar, toLocalDateString } from '@/utils/datetime';
import DownloadIcon from '@/assets/Download';

const HOURS_PER_DAY = 8;

function TimeBar(props) {
  const widths = createMemo(() =>
    (props.timeEntries()[props.day] || []).map((entry) => [
      (Number(entry.hours) / HOURS_PER_DAY) * 100,
      entry,
    ])
  );
  const totalWidth = createMemo(() =>
    widths().reduce((sum, [w]) => sum + w, 0)
  );

  return (
    <div class="time-bar">
      <For each={widths()}>
        {([w, entry]) => (
          <Tooltip
            trigger={
              <a
                href={entry.url}
                class="time-bar-fill"
                style={{ width: `${w}%`, '--time-bar-fill-color': entry.color?.trim() || 'var(--color-sky-600)' }}
                target="_blank"
                rel="noreferrer"
                aria-label={`${entry.project}: ${entry.hours} hours`}
              />
            }
          >
            <div class="bg-slate-600 text-white rounded p-2">
              <p>Project: {entry.project}</p>
              <p>Time: {entry.hours}h</p>
            </div>
          </Tooltip>
        )}
      </For>
      {totalWidth() < 100 && (
        <div
          class="time-bar-fill-rest"
          style={{ width: `${100 - totalWidth()}%` }}
        />
      )}
    </div>
  );
}

function Time(props) {
  const [store] = useStore();
  const month = createMemo(() => getMonthCalendar(store.selectedMonth));
  const hasTime = () => store.timeMonth === store.selectedMonth;
  const isToday = (day) => day === toLocalDateString();

  const timeEntries = createMemo(() => {
    if (!hasTime()) return {};
    return store.sites.reduce((acc, site) => {
      Object.entries(site.timeEntries || {}).forEach(([day, entries]) => {
        if (day < month().from || day > month().to) return;
        if (!acc[day]) {
          acc[day] = [];
        }
        acc[day].push(
          ...entries.map((entry) => ({ ...entry, color: site.color }))
        );
      });
      return acc;
    }, {});
  });

  const rounded = (hours) => Number(hours.toFixed(10));

  // Calendar, bars, and totals all follow the same selected-month cache.
  const totals = createMemo(() => {
    let overall = 0;
    const perDay = {};
    const perWeek = {};

    // Precompute totals for each day
    for (const [date, entries] of Object.entries(timeEntries() || {})) {
      perDay[date] = rounded(entries.reduce((sum, e) => sum + (Number(e.hours) || 0), 0));
      overall += perDay[date];
    }

    // Precompute totals for each week
    for (const week of month().weeks) {
      const weekKey = `${week[week.length - 1]}_${week[0]}`;
      perWeek[weekKey] = rounded(week.reduce((sum, day) => sum + (perDay[day] || 0), 0));
    }

    return { perDay, perWeek, overall: rounded(overall) };
  });

  const sectionTitle = createMemo(() => `Spent time · ${hasTime() ? `${totals().overall}h` : '—'}`);

  function openMonthPicker(event) {
    const input = event.currentTarget;
    if (input.disabled || typeof input.showPicker !== 'function') return;
    try {
      input.showPicker();
      // Avoid opening twice when the native indicator was the click target.
      event.preventDefault();
    } catch {
      // Native text/keyboard editing remains available if showPicker is unsupported
      // or denied (for example, in an embedded preview without user activation).
    }
  }

  return (
    <div id="time" aria-busy={store.loading}>
      <div class="time-toolbar">
        <label class="month-field">
          <span>Month</span>
          <input
            type="month"
            aria-label="Time month"
            min="1000-01"
            max="9999-12"
            required
            value={store.selectedMonth}
            disabled={store.loading}
            onClick={openMonthPicker}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") openMonthPicker(event);
            }}
            onChange={(event) => {
              const value = event.currentTarget.value;
              if (value) props.onMonthChange(value);
              else event.currentTarget.value = store.selectedMonth;
            }}
          />
        </label>
        <button
          class="form-btn export-button"
          aria-label="Export timesheet"
          disabled={store.loading || !store.sites.length}
          onClick={props.onExport}
        >
          <DownloadIcon />
          <span>{props.exporting ? "Exporting…" : "Export CSV"}</span>
        </button>
      </div>
      <Show when={!store.sites.length}>
        <p class="view-description">Add a Redmine site in Settings to load time.</p>
      </Show>
      <Section title={sectionTitle}>
        <ul class="weeks-list">
          <For each={month().weeks}>
            {(week) => {
              const firstDay = week[week.length - 1];
              const lastDay = week[0];
              return (
                <li class="weeks-list-item">
                  <p class="week-title">
                    {toLocaleDateString(firstDay)} -{' '}
                    {toLocaleDateString(lastDay)}
                    <span class="week-total">
                      {hasTime() ? `${totals().perWeek[`${firstDay}_${lastDay}`] || 0}h` : '—'}
                    </span>
                  </p>
                  <ul class="days-list">
                    <For each={week}>
                      {(day) => (
                        <li
                          class="days-list-item"
                          classList={{ "is-today": isToday(day) }}
                          aria-current={isToday(day) ? "date" : undefined}
                          title={isToday(day) ? "Today" : undefined}
                        >
                          <p class="day-title">
                            {toLocaleDateString(day, 'en-US', {
                              weekday: 'short',
                            })}
                          </p>
                          <div class="day-time">
                            <span class="day-total">
                              {hasTime() ? `${totals().perDay[day] || 0} h` : '—'}
                            </span>
                            <TimeBar day={day} timeEntries={timeEntries} />
                          </div>
                        </li>
                      )}
                    </For>
                  </ul>
                </li>
              );
            }}
          </For>
        </ul>
      </Section>
    </div>
  );
}

export default Time;
