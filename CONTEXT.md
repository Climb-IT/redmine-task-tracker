# Codebase context

This is a Manifest V3 Chromium side-panel extension, written in JavaScript/JSX with SolidJS and built by Vite. There is no backend. `public/background.js` opens the side panel; `src/index.jsx` mounts the store, tooltip provider, and application. `public/manifest.json` declares storage, side-panel, identity, and host permissions. Google Calendar code exists in `src/api/google.js` but is not wired into the tracker UI.

## Source map

- `src/store.jsx`: shared Solid store and browser-local persistence (`chrome.storage.local`, with `localStorage` for Vite development). Hydrates sites/accounts/issues/time, `timeMonth`, refresh timestamp, and `timesheetName` before mounting sections. Selected month defaults to the local current month; it is session state, not persisted.
- `src/App.jsx`: accessible tabs, refresh/time-loading/export orchestration. Requests are mutually exclusive through `store.loading`. Entering Time/changing month fetches that month unless the cache marker matches; failed loads get one automatic attempt per visit/month, not an infinite retry loop.
- `src/api/user.js`: resolves the API key's Redmine account for each site.
- `src/api/issues.js`: paginates current assigned issues and filters against each resolved user ID. Separate issue lookup includes closed issues and batches unique IDs to bound URL length.
- `src/api/time.js`: paginates the current user's time entries for an explicit range, applies excluded project names, normalizes fields, and groups by ISO date. Project-only entries have no `issue_id` and link to their project's time entries.
- `src/utils/timesheet.js`: testable export service with explicit API dependencies. Fetches accounts/time afresh, preserves configured site order (without a Site column), sorts within sites, retrieves subjects, collects custom fields under unique output labels, and returns CSV, filename, totals, and warnings. Does not write storage or download files.
- `src/utils/csv.js`: CSV escaping/formula protection and browser download with UTF-8 BOM.
- `src/utils/datetime.js`: validated full-month API/export ranges, timezone-safe date-only labels, and weekday chart calendars. The current month's chart ends at this workweek's Friday, clipped to the month; other months show all weekdays.
- `src/sections/issues`: current directly assigned issues, grouped by site, with defensive filtering of cached data. Does not follow the Time month's selection.
- `src/sections/time`: selected-month calendar/bars and daily/weekly/overall totals across sites. Hides stale caches when `timeMonth` differs from `selectedMonth`. The native month input opens its picker on whole-field clicks or Enter/Space, with normal text editing as a fallback.
- `src/sections/settings`: ordered site configuration and the global timesheet filename prefix. Save persists configuration and invalidates the time-cache marker. `src/utils/sites.js` takes only editable configuration from drafts and preserves caches from the current matching saved URL/API key, never from stale drafts. Account changes clear old cached data.
- `src/ui/Notification.jsx`: fixed, dismissible status/error/warning feedback, outside document flow. Loading is announced in a screen-reader live region and shown in the action controls, not inserted above content.
- `src/ui`, `src/tooltip.jsx`, `src/style.css`: shared dark, compact presentation. Site borders and time bars explicitly fall back to the default sky color when no color is configured.
- `test`: dependency-free Node unit/service tests with mocked fetch.
- `scripts/check-browser-ux.mjs`: reusable Playwright-page regression driver, isolated browser context and intercepted fixtures; no real credentials or live API calls.

## Contracts and boundaries

- Site order in Settings is the timesheet grouping order. IDs are local to a Redmine site, not globally unique.
- Issue filtering must not filter time entries: time spent on issues no longer assigned to the user still belongs in the timesheet.
- Only Time and export share the selected month. Issues are current assignments, not a historical snapshot.
- API date keys are `YYYY-MM-DD`. Sort before formatting to `DD/MM/YYYY`; never shift date-only values through a local timezone.
- The chart shows weekdays, and only the current workweek and earlier for the current month. Overall monthly totals and export retain all entries, even on hidden weekends/future dates. CSV always covers the complete selected month.
- Time-entry custom fields can differ by site. Do not hard-code billing values or let field names overwrite core data or collide with allocated output headers.
- `timeMonth` tags the single persisted time cache. Missing/invalidated markers trigger a new fetch on entering Time. A failed fetch never relabels stale entries as belonging to the selected month.
- A missing issue subject is a warning, not grounds to drop hours. A failed API request blocks export rather than creating a partial report.
- Filename prefix is `timesheetName` in browser-local storage. Blank/unset defaults to `Timesheet`; changes apply after Save with no rebuild. There is no filename environment setting.
- Credentials belong in browser-local settings, never tracked files or build-time environment variables.
- `vite.config.js` proxies API calls only in development. Production calls Redmine directly using extension host permissions.

## Verification

Run `npm test`, `TZ=America/Los_Angeles npm test`, `npm run build`, and `git diff --check`. After a build, reload the unpacked `dist` extension in Chrome. Invoke the browser regression driver with an existing Playwright Page and dev/preview base URL. Browser checks should mock Redmine responses unless live-server access is explicitly available; fixtures must not contain real credentials or private issue content.
