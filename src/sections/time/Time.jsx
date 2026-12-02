import { For, Show, createMemo } from 'solid-js';
import Section from '@/ui/Section';
import { Tooltip } from '@/ui';
import useStore from '@/store';
import { addDays, getMonthCalendar, isWeekend, toLocalDateString, toLocaleDateString } from '@/utils/datetime';
import { monthTarget, weekShortfall, weekSummary } from '@/utils/timeTotals';
import { formatHours, formatShare, summarize } from '@/utils/summary';
import { EXPORT_FORMATS } from '@/utils/formats';
import { rangeLabel, shiftMonth } from '@/utils/months';
import MonthPicker from './MonthPicker';
import DownloadIcon from '@/assets/Download';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayEntries(store, day) {
  const entries = [];
  for (const site of store.sites) {
    for (const entry of site.timeEntries?.[day] || []) {
      entries.push({ ...entry, color: site.color });
    }
  }
  return entries;
}

/**
 * The bar is exactly one daily target wide. Time logged fills it in the site's
 * colour; a past day that falls short shows an amber dashed box up to the target.
 * Anything beyond the target is reported next to the bar as a `+2h` chip, so an
 * overtime day never has to be squeezed into the same width as a normal one.
 */
function DayBar(props) {
  const total = createMemo(() => props.entries.reduce((sum, entry) => sum + (Number(entry.hours) || 0), 0));
  const fill = createMemo(() => Math.min(100, (total() / props.scaleMax) * 100));
  const under = createMemo(() => props.past && props.target > 0 && total() < props.target);
  const label = createMemo(() => {
    const parts = [`${props.dayName} ${props.dayLabel}: ${formatHours(total())}h`];
    if (props.target > 0) {
      parts.push(`of ${formatHours(props.target)}h`);
      if (total() > props.target) parts.push(`${formatHours(total() - props.target)}h over`);
      if (under()) parts.push(`${formatHours(props.target - total())}h short`);
    }
    const detail = props.entries
      .filter((entry) => Number(entry.hours) > 0)
      .map((entry) => `${entry.project} ${formatHours(entry.hours)}h`);
    if (detail.length) parts.push(detail.join(', '));
    return parts.join(', ');
  });

  return (
    <div class="day-bar" role="img" aria-label={label()}>
      <div class="bar-track">
        <div class="bar-fill" style={{ width: `${fill()}%` }}>
          <For each={props.entries}>
            {(entry) => (
              <Tooltip
                trigger={
                  <a
                    href={entry.url}
                    class="bar-segment"
                    tabindex="-1"
                    style={{
                      flex: `${Number(entry.hours) || 0} 1 0`,
                      '--bar-color': entry.color?.trim() || 'var(--color-sky-600)',
                    }}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <div class="bg-slate-600 text-white rounded p-2">
                  <p>Project: {entry.project}</p>
                  <p>Time: {formatHours(entry.hours)}h</p>
                </div>
              </Tooltip>
            )}
          </For>
        </div>
        <Show when={under()}>
          <span class="bar-under" style={{ left: `${fill()}%`, width: `${100 - fill()}%` }} />
        </Show>
      </div>
    </div>
  );
}

function Time(props) {
  const [store] = useStore();
  const calendar = createMemo(() => getMonthCalendar(store.selectedMonth));
  const hasTime = () => store.timeMonth === store.selectedMonth;
  const today = () => toLocalDateString();
  const target = () => store.dailyTarget;

  const perDay = createMemo(() => {
    const days = {};
    if (!hasTime()) return days;
    for (const site of store.sites) {
      for (const [day, entries] of Object.entries(site.timeEntries || {})) {
        if (day < calendar().from || day > calendar().to) continue;
        days[day] = (days[day] || 0) + entries.reduce((sum, entry) => sum + (Number(entry.hours) || 0), 0);
      }
    }
    return days;
  });

  const overall = createMemo(() => Number(Object.values(perDay()).reduce((sum, hours) => sum + hours, 0).toFixed(10)));

  const longestDay = createMemo(() => Object.values(perDay()).reduce((most, hours) => Math.max(most, hours), 0));
  // One bar is one target. With the reminder off, fall back to the longest day.
  const scaleMax = createMemo(() => (target() > 0 ? target() : Math.max(1, longestDay())));

  const targetTotal = createMemo(() => monthTarget(calendar(), target(), today()));
  const shortfall = createMemo(() => Math.max(0, Number((targetTotal() - overall()).toFixed(10))));

  // Chronological order for both levels: old weeks first, and Mon -> Fri inside a
  // week. A weekend day earns a row only when it has hours.
  const weeks = createMemo(() => {
    // calendar().weeks is newest-first, which is the order the panel shows.
    const ordered = calendar().weeks;
    const list = ordered.map((week, weekIndex) => {
      const key = `${week[week.length - 1]}_${week[0]}`;
      // Only the oldest week (last in this order) owns the month's leading days.
      const summary = weekSummary(perDay(), week, {
        leadingFrom: weekIndex === ordered.length - 1 ? calendar().from : undefined,
      });
      const span = { from: addDays(week[week.length - 1], -(new Date(`${week[week.length - 1]}T00:00:00Z`).getUTCDay() || 7) + 1) };
      const days = [];
      for (let index = 0; index < 7; index++) {
        const day = addDays(span.from, index);
        if (day < calendar().from || day > calendar().to) continue;
        if (isWeekend(day) && !(perDay()[day] > 0)) continue;
        days.push(day);
      }
      return {
        key,
        days,
        total: summary.total,
        missing: weekShortfall(perDay(), week, { target: target(), today: today() }),
      };
    });
    return list;
  });

  const summary = createMemo(() => {
    const items = [];
    for (const [siteIndex, site] of store.sites.entries()) {
      if (!hasTime()) break;
      for (const [day, entries] of Object.entries(site.timeEntries || {})) {
        if (day < calendar().from || day > calendar().to) continue;
        for (const entry of entries) {
          items.push({
            siteIndex,
            siteLabel: site.title || site.url,
            siteColor: site.color,
            project: entry.project,
            activity: entry.activity,
            hours: entry.hours,
          });
        }
      }
    }
    return summarize(items, { precision: 0 });
  });

  const siteColors = createMemo(() => store.sites.map((site) => site.color?.trim() || 'var(--color-sky-600)'));

  return (
    <div id="time" aria-busy={store.loading}>
      <div class="time-toolbar">
        <div class="month-nav">
          <button
            type="button"
            class="month-step"
            aria-label="Previous month"
            disabled={store.loading}
            onClick={() => props.onMonthChange(shiftMonth(store.selectedMonth, -1))}
          >‹</button>
          <MonthPicker
            value={store.selectedMonth}
            disabled={store.loading}
            onChange={props.onMonthChange}
          />
          <button
            type="button"
            class="month-step"
            aria-label="Next month"
            disabled={store.loading || store.selectedMonth >= shiftMonth(toLocalDateString().slice(0, 7), 0)}
            onClick={() => props.onMonthChange(shiftMonth(store.selectedMonth, 1))}
          >›</button>
        </div>
        <button
          class="form-btn export-button"
          aria-label="Export timesheet"
          title={EXPORT_FORMATS.some((format) => store.exportFormats?.[format]) ? undefined : 'Enable CSV or PDF in Settings'}
          disabled={store.loading || !store.sites.length || !EXPORT_FORMATS.some((format) => store.exportFormats?.[format])}
          onClick={props.onExport}
        >
          <DownloadIcon />
          <span>{props.exporting ? 'Exporting…' : 'Export'}</span>
        </button>
      </div>

      <Show when={!store.sites.length}>
        <p class="view-description">Add a Redmine site in Settings to load time.</p>
      </Show>

      <p class="month-strip" aria-live="polite">
        <strong>{hasTime() ? `${formatHours(overall())}h` : '—'}</strong>
        <span>of {formatHours(targetTotal())}h target</span>
        <Show when={hasTime() && shortfall() > 0}>
          <span class="strip-short">−{formatHours(shortfall())}h</span>
        </Show>
      </p>

      <div class="time-panel">
        <ul class="weeks-list">
          <For each={weeks()}>
            {(week) => (
              <li class="week">
                <p class="week-header">
                  <span class="week-range">{rangeLabel(week.days[0], week.days[week.days.length - 1])}</span>
                  <span class="week-numbers">
                    <Show when={hasTime() && week.missing > 0}>
                      <span class="week-short">−{formatHours(week.missing)}h</span>
                    </Show>
                    <span class="week-total">{hasTime() ? `${formatHours(week.total)}h` : '—'}</span>
                  </span>
                </p>
                <ul class="days-list">
                  <For each={week.days}>
                    {(day) => {
                      const weekend = isWeekend(day);
                      const past = day < today();
                      const isToday = day === today();
                      const hours = () => perDay()[day] || 0;
                      return (
                        <li class="day-row" classList={{ 'is-today': isToday }}>
                          <span class="day-name" classList={{ 'is-today': isToday }}>
                            {DAY_NAMES[new Date(`${day}T00:00:00Z`).getUTCDay()]}
                          </span>
                          <span
                            class="day-hours"
                            classList={{
                              'is-short': !weekend && hasTime() && past && hours() < target(),
                              'is-future': hasTime() && !past && !isToday && hours() === 0,
                            }}
                          >
                            {!hasTime() ? '—' : !past && !isToday && hours() === 0 ? '—' : `${formatHours(hours())}h`}
                          </span>
                          <DayBar
                            dayName={DAY_NAMES[new Date(`${day}T00:00:00Z`).getUTCDay()]}
                            dayLabel={toLocaleDateString(day, 'en-US', { day: 'numeric', month: 'short' })}
                            entries={dayEntries(store, day)}
                            target={weekend ? 0 : target()}
                            scaleMax={scaleMax()}
                            past={past}
                          />
                          <span class="day-over">
                            {hasTime() && !weekend && target() > 0 && hours() > target()
                              ? `+${formatHours(hours() - target())}h`
                              : ''}
                          </span>
                        </li>
                      );
                    }}
                  </For>
                </ul>
              </li>
            )}
          </For>
        </ul>
      </div>

      <Show when={hasTime() && summary().total > 0}>
        <Section title="Hours summary">
          <div class="summary">
            <p class="summary-heading">By project</p>
            <For each={summary().sites}>
              {(site) => {
                const color = () => siteColors()[site.index] || 'var(--color-sky-600)';
                // A site is a peer group: a site with one project collapses into a
                // single site row (still dotted and bold), never a child of another site.
                const collapsed = site.projects.length === 1;
                return (
                  <div class="summary-group">
                    <Show when={summary().sites.length > 1}>
                      <p class="summary-site">
                        <span class="summary-dot" style={{ background: color() }} />
                        <span class="summary-name">
                          {collapsed ? `${site.label} › ${site.projects[0].name}` : site.label}
                        </span>
                        <span class="summary-hours">{formatHours(site.hours)}h</span>
                        <span class="summary-share">{formatShare(site.share)}</span>
                      </p>
                      <Show when={collapsed}>
                        <span
                          class="summary-site-bar"
                          style={{ width: `${Math.max(site.share, 0.5)}%`, background: color() }}
                        />
                      </Show>
                    </Show>
                    <Show when={!collapsed}>
                      <For each={site.projects}>
                        {(project) => (
                          <div
                            class="summary-row"
                            classList={{ 'is-single-site': summary().sites.length === 1 }}
                            style={{ '--row-color': color() }}
                          >
                            <p class="summary-line">
                              <span class="summary-name">{project.name}</span>
                              <span class="summary-hours">{formatHours(project.hours)}h</span>
                              <span class="summary-share">{formatShare(project.share)}</span>
                            </p>
                            <span class="summary-bar" style={{ width: `${Math.max(project.share, 0.5)}%` }} />
                          </div>
                        )}
                      </For>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </Section>
      </Show>
    </div>
  );
}

export default Time;
