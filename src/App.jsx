import { createSignal, createEffect, on } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { Issues, Time, Settings } from './sections';
import { Icon } from './ui';
import Notification from './ui/Notification';
import { loadUsers, loadIssues, loadTimeEntries, fetchIssuesByIds } from './api';
import useStore, { storage } from './store';
import RefreshIcon from '@/assets/Refresh';
import { downloadCSV } from './utils';
import { getMonthRange } from './utils/datetime';
import { createTimesheet } from './utils/timesheet';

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
      const updated = {
        sites: sites.map((site, index) => ({
          ...site,
          user: users[index],
          issues: issues[index],
          timeEntries: timeEntries[index],
        })),
        timeMonth: month,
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
      const result = await createTimesheet(
        store.sites.map((site) => ({ ...site })),
        getMonthRange(store.selectedMonth),
        { loadUsers, loadTimeEntries, fetchIssuesByIds },
        store.timesheetName
      );
      downloadCSV(result.csv, result.filename);
      setStore('notice', {
        kind: result.warnings.length ? 'warning' : 'success',
        message: `Exported ${result.rowCount} entries (${result.totalHours}h). ${result.warnings.join(' ')}`.trim(),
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
