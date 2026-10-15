# Redmine Task Tracker Extension

A Chrome extension that helps you track and manage your Redmine tasks directly from your browser.

## Features

- View your Redmine tasks in a convenient sidebar
- Track time spent on tasks
- Show issues assigned directly to your account (not group assignments)
- Export a selected month's timesheet across all configured Redmine sites
- Quick access to your most important Redmine items

## Prerequisites

- npm or yarn
- Chrome or any Chromium-based browser

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/yourusername/redmine-extension.git
   cd redmine-extension
   ```

2. Install dependencies:

   ```bash
   npm install
   # or
   yarn
   ```

3. Build the extension:
   ```bash
   npm run build
   # or
   yarn build
   ```

## Loading the Extension in Chrome

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in the top-right corner)
3. Click "Load unpacked"
4. Select the `dist` directory from the project

## Development

To start the development server with hot-reload:

```bash
npm run dev
# or
yarn dev
```

## Redmine configuration and timesheets

1. Open **Settings**, add your Redmine sites with their URL and API key, then **Save settings**.
2. Click **Refresh data** to load each site's current user, current directly assigned issues, and time entries for the selected month. Account IDs are resolved separately for each site.
3. Open **Time** and choose **Month**. Its calendar, bars, and totals reload for that month. Click anywhere in the month field to open the picker, or use Enter/Space; keyboard text editing is also available.
4. Click **Export CSV** in the Time toolbar to export that same month. **Issues** always shows current direct assignments, not a historical/month-filtered list.

The Time calendar shows weekdays only. For the current month it stops at the current workweek (through Friday, clipped to the month); other months show all workweeks. The overall total and CSV still include every time entry in the selected month, including entries on hidden days. Loading stays in the controls, and dismissible success/error/warning notifications float over the page instead of shifting its content.

Export fetches fresh time entries for your account and the selected month. It does not depend on a previous refresh or export stale cached time. The configured **Filtered projects** list excludes comma-separated, case-insensitive project names from both the Time tab and export.

Rows are grouped in the order sites appear in Settings, then sorted by date ascending, numeric issue ID ascending, and time-entry ID as a stable tie-breaker. Project-only entries (no issue) sort before numbered issues on the same day. There is no Redmine Site column. Each row includes project, date (`DD/MM/YYYY`), user ID, name, login, activity, issue number/subject, comments, hours, and all time-entry custom fields returned by Redmine. The last column/row is **Total (h)**. Custom fields such as Payment Reference ID, Invoiced, and Billable are retained, including zero values; fields not returned by the server are not invented.

Deleted or inaccessible issues retain their time entries and issue numbers, with a warning that their subjects could not be retrieved. API failures show an error instead of downloading a potentially incomplete timesheet. CSV downloads use UTF-8 with a BOM for Excel, quote multiline content, and neutralize text that could execute as a spreadsheet formula.

### Configure the CSV filename

In **Settings → Timesheet export**, enter **Timesheet filename prefix** and click **Save settings**. For example, `Climb IT - pontaj` produces `Climb IT - pontaj (2026-09-01 - 2026-09-30).csv` for September 2026. Use `Climb IT` for that exact prefix. Unset or blank defaults to `Timesheet`; unsafe filename characters are replaced with hyphens.

The prefix is saved locally in the browser and applies immediately—no environment variable, restart, or rebuild. Redmine API keys also remain in browser-local settings; never put them in source files or build-time environment variables.

## Validation

```bash
npm test          # Built-in Node test runner; no extra test dependencies
npm run build
git diff --check
```

The tests cover direct assignments, API pagination, issue batching, missing users/issues, project-only time, site/date/issue ordering, unique custom-field headers, CSV safety, totals, account-cache isolation, and weekday/current-month calendar boundaries. `TZ=America/Los_Angeles npm test` checks date-only formatting outside UTC.

[`scripts/check-browser-ux.mjs`](scripts/check-browser-ux.mjs) exports a browser regression function accepting an existing Playwright `page` and an optional base URL (defaults to the Vite dev server). It creates an isolated browser context, uses fake credentials and intercepted Redmine fixtures, and checks month changes, picker triggers, settings persistence, site borders, non-shifting notifications, errors, and 320/380px layouts. It is not part of `npm test` and does not install a browser dependency. Run it from an existing Playwright harness:

```js
import checkBrowserUX from './scripts/check-browser-ux.mjs';
console.log(await checkBrowserUX(page));
```

See [CONTEXT.md](CONTEXT.md) for the source map and data flow.

## Building for Production

To build the extension for production:

```bash
npm run build
# or
yarn build
```

The production build will be available in the `dist` directory.

## Technologies Used

- [SolidJS](https://www.solidjs.com/) - A declarative JavaScript library for building user interfaces
- [Vite](https://vitejs.dev/) - Next Generation Frontend Tooling
- [Tailwind CSS](https://tailwindcss.com/) - A utility-first CSS framework

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is licensed under the MIT License - see the [LICENSE.md](LICENSE.md) file for details.

## Support

For support, please open an issue in the GitHub repository.

## Screenshots

![Redmine Task Tracker Screenshot](public/redmine-task-tracker.png)

---

Happy tracking! 🚀
