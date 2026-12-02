import { createSignal, createEffect, on } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { Issues, Time, Settings } from './sections';
import { Icon } from './ui';
import Notification from './ui/Notification';
import { loadUsers, loadIssues, loadTimeEntries, fetchIssuesByIds } from './api';
import useStore, { storage } from './store';
import RefreshIcon from '@/assets/Refresh';
import { downloadCSV, downloadPDF } from './utils';
import { getMonthRange } from './utils/datetime';
import { createTimesheet } from './utils/timesheet';
import { EXPORT_FORMATS } from './utils/formats';
import { mergeRecent, recentKey } from './utils/recent';

const tabs = [
  { name: 'Issues', component: Issues },
  { name: 'Time', component: Time },
  { name: 'Settings', component: Settings },
];

function App() {
  const [store, { setStore, setLoading, setErrors }] = useStore();
  const [tab, setTab] = createSignal('Issues');
  const [operation, setOperation] = createSignal('');
  let lastTimeAttempt = null;

  async function refresh(timeOnly = false) {
    if (store.loading || !store.initialized || !store.sites.length) return;
    setLoading(true);
    setOperation(timeOnly ? 'time' : 'refresh');
    setErrors([]);
    setStore('notice', null);
    const sites = store.sites.map((site) => ({ ...site }));
    const month = store.selectedMonth;
    try {
      const { from, to } = getMonthRange(month);
      const users = timeOnly ? sites.map((site) => site.user) : await loadUsers(sites);
      const [issues, timeEntries] = await Promise.all([
        timeOnly ? sites.map((site) => site.issues) : loadIssues(sites, users),
        loadTimeEntries(sites, from, to),
      ]);
      // Remember every issue that received time, so umbrella tickets you bill
      // weekly stay one click away even though Redmine never assigns them.
      const recentIssues = { ...store.recentIssues };
      sites.forEach((site, index) => {
        const key = recentKey(site.url, users[index]?.id ?? site.user?.id);
        const subjects = new Map((issues[index] || []).map((issue) => [Number(issue.id), issue.subject]));
        const additions = Object.values(timeEntries[index] || {}).flat()
          .filter((entry) => entry.issue_id != null)
          .map((entry) => ({
            id: entry.issue_id,
            project: entry.project,
            lastUsed: entry.spent_on,
            subject: subjects.get(Number(entry.issue_id)) || '',
          }));
        recentIssues[key] = mergeRecent(recentIssues[key], additions);
      });

      const updated = {
        sites: sites.map((site, index) => ({
          ...site,
          user: users[index],
          issues: issues[index],
          timeEntries: timeEntries[index],
        })),
        timeMonth: month,
        recentIssues,
        ...(!timeOnly && { lastRefresh: Date.now() }),
      };
      await storage.set(updated);
      setStore({ ...updated, loaded: true });
      if (!timeOnly) setStore('notice', { kind: 'success', message: 'Redmine data refreshed.' });
    } catch (error) {
      setErrors([error]);
    } finally {
      setOperation('');
      setLoading(false);
    }
  }

  // Only Time follows the selected month. Busy completion is a dependency so
  // opening Time during another operation cannot strand an unloaded month.
  // One automatic attempt per visit/month avoids retry loops after API failures.
  createEffect(on(
    [tab, () => store.selectedMonth, () => store.initialized, () => store.loading, () => store.timeMonth],
    ([active, month, ready, busy, cachedMonth]) => {
      if (active !== 'Time') { lastTimeAttempt = null; return; }
      if (ready && !busy && store.sites.length && cachedMonth !== month && lastTimeAttempt !== month) {
        lastTimeAttempt = month;
        void refresh(true);
      }
    }
  ));

  function changeMonth(value) {
    if (store.loading) return;
    try {
      getMonthRange(value);
      setStore('selectedMonth', value);
    } catch (error) {
      setErrors([error]);
    }
  }

  async function exportTimesheet() {
    if (store.loading || !store.initialized || !store.sites.length) return;
    setLoading(true);
    setOperation('export');
    setErrors([]);
    setStore('notice', null);
    try {
      // Only the formats enabled in Settings are built and downloaded.
      const formats = EXPORT_FORMATS.filter((format) => store.exportFormats[format]);
      const result = await createTimesheet(
        store.sites.map((site) => ({ ...site })),
        getMonthRange(store.selectedMonth),
        { loadUsers, loadTimeEntries, fetchIssuesByIds },
        store.timesheetName,
        { formats, csvDelimiter: store.csvDelimiter }
      );
      if (formats.includes('csv')) downloadCSV(result.csv, result.filename);
      if (formats.includes('pdf')) downloadPDF(result.pdf, result.pdfFilename);
      setStore('notice', {
        kind: result.warnings.length ? 'warning' : 'success',
        message: `Exported ${result.rowCount} entries (${result.totalHours}h) as ${formats.map((format) => format.toUpperCase()).join(' and ')}. ${result.warnings.join(' ')}`.trim(),
      });
    } catch (error) {
      setErrors([error]);
    } finally {
      setOperation('');
      setLoading(false);
    }
  }

  function navigateTabs(event) {
    const index = tabs.findIndex((item) => item.name === tab());
    const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    setTab(tabs[next].name);
    document.getElementById(`tab-${tabs[next].name}`).focus();
  }

  return (
    <div id="redmine-task-tracker">
      <header class="app-header">
        <nav class="tabs-menu" role="tablist" aria-label="Tracker sections" onKeyDown={navigateTabs}>
          {tabs.map((item) => (
            <button
              id={`tab-${item.name}`}
              role="tab"
              aria-selected={item.name === tab()}
              aria-controls={`panel-${item.name}`}
              tabIndex={item.name === tab() ? 0 : -1}
              onClick={() => setTab(item.name)}
              classList={{ 'tab-btn': true, active: item.name === tab() }}
            >
              {item.name}
            </button>
          ))}
        </nav>
        <Icon
          onClick={() => refresh()}
          label="Refresh data"
          title={store.lastRefresh ? `Refresh data · Last refreshed ${new Date(store.lastRefresh).toLocaleString()}` : 'Refresh data'}
          disabled={store.loading || !store.initialized || !store.sites.length}
          size="18px"
          classList={{ loading: operation() === 'refresh' || operation() === 'time' }}
        >
          <RefreshIcon />
        </Icon>
      </header>
      <span class="sr-only" role="status">{store.loading ? 'Loading Redmine data…' : ''}</span>
      <main class="tab-content" role="tabpanel" id={`panel-${tab()}`} aria-labelledby={`tab-${tab()}`}>
        {store.initialized && <Dynamic
          component={tabs.find((item) => item.name === tab())?.component}
          onMonthChange={changeMonth}
          onExport={exportTimesheet}
          exporting={operation() === 'export'}
        />}
      </main>
      <Notification />
    </div>
  );
}

export default App;
