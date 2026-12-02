import { createContext, useContext, onMount } from "solid-js";
import { sanitizeSites } from "./utils/sites";
import { sanitizeCsvDelimiter, sanitizeExportFormats } from "./utils/formats";
import { DEFAULT_DAILY_TARGET, sanitizeDailyTarget } from "./utils/timeTotals";
import { sanitizeRecentIssues } from "./utils/recent";
import { createStore } from "solid-js/store";
import { getCurrentMonth } from "./utils";

export const StoreContext = createContext();

const _localStorage = {
  get: async (key) => {
    return new Promise((resolve) => {
      resolve({
        [key]: JSON.parse(localStorage.getItem(key)),
      });
    });
  },
  set: async (obj) => {
    return new Promise((resolve) => {
      Object.entries(obj).forEach(([key, value]) => {
        localStorage.setItem(key, JSON.stringify(value));
      });
      resolve();
    });
  },
  onChanged: {
    addListener: () => {},
    removeListener: () => {},
  },
};

export const storage = globalThis.chrome?.storage?.local || _localStorage;

export function StoreProvider(props) {
  const currentMonth = getCurrentMonth();
  const [state, setState] = createStore({
    sites: [],
    loading: false,
    loaded: false,
    errors: [],
    lastRefresh: 0,
    currentMonth,
    selectedMonth: currentMonth.from.slice(0, 7),
    timeMonth: null,
    timesheetName: 'Timesheet',
    exportFormats: { csv: true, pdf: true },
    csvDelimiter: ',',
    dailyTarget: DEFAULT_DAILY_TARGET,
    recentIssues: {},
    initialized: false,
    notice: null,
  });

  const setSites = (sites) => setState("sites", sites);
  const setLoading = (loading) => setState("loading", loading);
  const setLoaded = (loaded, errors = []) => {
    setState((state) => ({
      loaded,
      loading: false,
      ...(loaded ? { errors: [] } : { errors: [...state.errors, ...errors] }),
    }));
  };
  const setErrors = (errors) => setState("errors", errors);
  const setError = (error) =>
    setState((state) => ({ errors: [...state.errors, error] }));

  const store = [
    state,
    {
      setStore: setState,
      setSites,
      setLoading,
      setLoaded,
      setErrors,
      setError,
    },
  ];

  async function loadLocalStorage() {
    try {
      const [sites, lastRefresh, timeMonth, timesheetName, exportFormats, csvDelimiter, dailyTarget, recent] = await Promise.all([
        storage.get("sites"), storage.get("lastRefresh"),
        storage.get("timeMonth"), storage.get("timesheetName"),
        storage.get("exportFormats"), storage.get("csvDelimiter"),
        storage.get("dailyTarget"), storage.get("recentIssues"),
      ]);
      setState({
        sites: sanitizeSites(sites.sites),
        lastRefresh: lastRefresh.lastRefresh || 0,
        timeMonth: timeMonth.timeMonth || null,
        timesheetName: typeof timesheetName.timesheetName === "string"
          ? timesheetName.timesheetName : "Timesheet",
        exportFormats: sanitizeExportFormats(exportFormats.exportFormats),
        csvDelimiter: sanitizeCsvDelimiter(csvDelimiter.csvDelimiter),
        dailyTarget: sanitizeDailyTarget(dailyTarget.dailyTarget),
        recentIssues: sanitizeRecentIssues(recent.recentIssues),
      });
    } catch (error) {
      setErrors([error]);
    } finally {
      setState("initialized", true);
    }
  }

  // function onLocalStorageChanged(changes) {
  //   if (changes.sites) {
  //     loadLocalStorage();
  //   }
  // }

  onMount(() => {
    loadLocalStorage();
    // chrome.storage?.local.onChanged.addListener(onLocalStorageChanged);
  });

  // onCleanup(() => {
  //   chrome.storage?.local.onChanged.removeListener(onLocalStorageChanged);
  // });

  return (
    <StoreContext.Provider value={store}>
      {props.children}
    </StoreContext.Provider>
  );
}

export function useSites() {
  const [store, { setSites }] = useContext(StoreContext);
  return [store.sites, setSites];
}

export function useCurrentMonth() {
  const [store] = useContext(StoreContext);
  return store.currentMonth;
}

export default function useStore() {
  const store = useContext(StoreContext);
  return store;
}
