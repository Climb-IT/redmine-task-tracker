# Redmine Task Tracker Extension

A Chrome extension that helps you track and manage your Redmine tasks directly from your browser.

## Features

- View your Redmine tasks in a convenient sidebar
- Track time spent on tasks
- Show issues assigned directly to your account (not group assignments)
- Export a selected month's timesheet across all configured Redmine sites, as CSV and PDF
- See where the month's hours went, per project and per activity, without opening a spreadsheet
- Reach the tickets you log to every week even when nobody assigns them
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
3. Open **Time** and pick a month with the `‹`/`›` buttons or the month button (`November 2026 ▾`), which opens a dark month grid with its own year stepper. Days, weeks, totals and bars reload for that month; nothing is fetched twice for the same month.
4. Click **Export** in the Time toolbar to download that same month as two files, CSV and PDF. **Issues** shows current direct assignments plus a **Recently logged** list of tickets that took time but are not assigned to you, and a local search box that matches `#id`, subject, project or tracker (accents are ignored, so `sedinta` finds `Ședință`).

Weeks are listed most recent first, with Mon → Fri inside each week. For the current month the list stops at the current workweek (through Friday, clipped to the month); other months show all workweeks. Weekend days get a row only when they hold hours, so the weeks always add up to the month total. **Issues** keeps the assigned list and the recently-logged list in separate blocks with their own headings. The strip above the calendar reads like `60h of 168h target −108h`: hours logged, target hours for the elapsed weekdays, and the shortfall.

Every day uses one bar grammar: the bar is exactly one daily target wide and fills with solid segments in each site's colour. A past day that falls short of the target shows an amber dashed box up to the target; a day over the target fills the bar and gets a `+2h` chip beside it, so overtime is stated rather than squeezed into the same width. Weekend rows have no tick and no shortfall. Loading stays in the controls, and dismissible success/error/warning notifications float over the page instead of shifting its content.

Export fetches fresh time entries for your account and the selected month. It does not depend on a previous refresh or export stale cached time. The configured **Filtered projects** list excludes comma-separated, case-insensitive project names from both the Time tab and export.

The **Hours summary** under the calendar lists projects as shares of the whole month: site rows with a colour dot and project rows with a share bar. A site with a single project collapses into one bold `Site › Project` row that stays a peer of the other sites, never a child of the site above it. The PDF repeats exactly that project summary on its own page after the entry table (no activity breakdown anywhere); the CSV stays raw data.

Export rows are grouped in the order sites appear in Settings, then sorted by date ascending, numeric issue ID ascending, and time-entry ID as a stable tie-breaker. Project-only entries (no issue) sort before numbered issues on the same day. There is no Redmine Site column. Each row includes project, date (`DD/MM/YYYY`), user ID, name, login, activity, issue number/subject, hours, and all time-entry custom fields returned by Redmine. Time-entry comments are not exported. The last column/row is **Total (h)**. Custom fields such as Payment Reference ID, Invoiced, and Billable are retained, including zero values; fields not returned by the server are not invented.

Deleted or inaccessible issues retain their time entries and issue numbers, with a warning that their subjects could not be retrieved. API failures show an error instead of downloading a potentially incomplete timesheet. CSV downloads use UTF-8 with a BOM for Excel, quote multiline content, and neutralize text that could execute as a spreadsheet formula.

The PDF is generated in the browser with no library and no network access: an A4 landscape table with a repeated header on every page, striped rows, the report period and entry count, and `Total <h> h` plus page numbers in the footer. Both files are produced from one fetch, so their contents always match. Because the built-in PDF fonts have no Romanian `ș`/`ț`/`ă` glyphs, PDF text is folded to ASCII (`Ștefan Țintea` becomes `Stefan Tintea`); the CSV keeps the exact Unicode values, so use the CSV whenever diacritics must be preserved. Column widths follow the content: short columns such as date and hours keep the width they need and the rest share the remaining space. Cell text and header labels wrap onto as many lines as they need, and a row that outgrows a page continues at the top of the next one, so no project, issue, comment, custom-field value, or header is ever cut off.

### Choose export formats

In **Settings → Timesheet export**, tick **CSV** and/or **PDF**. Both are on by default; the panel refuses to save with both off and the Export button stays disabled until one is enabled. Only the ticked formats are generated, so choosing CSV alone never builds a PDF. The choice is stored locally with the rest of your settings.

The **Comments**, **Payment Performed Class**, **Invoiced**, and **Billable** columns are dropped from both files before they are written, whatever a site returns. **CSV delimiter** chooses between `,` and `;` — pick the semicolon when Excel uses a locale where the comma is the decimal separator, otherwise every column lands in one cell. Other custom fields, including **Payment Reference ID**, are still exported.

### Configure the export filenames

In **Settings → Timesheet export**, enter **Timesheet filename prefix** and click **Save settings**. For example, `Climb IT - pontaj` produces `Climb IT - pontaj (2026-09-01 - 2026-09-30).csv` and `Climb IT - pontaj (2026-09-01 - 2026-09-30).pdf` for September 2026. Use `Climb IT` for that exact prefix. Unset or blank defaults to `Timesheet`; unsafe filename characters are replaced with hyphens.

**Settings → Working days** holds the **Daily target (hours)**, 8 by default. Past weekdays below it are highlighted in Time, each week shows the hours still missing (`−12h`), and `0` turns the reminder off.

The prefix is saved locally in the browser and applies immediately—no environment variable, restart, or rebuild. Redmine API keys also remain in browser-local settings; never put them in source files or build-time environment variables.

## Validation

```bash
npm test          # Built-in Node test runner; no extra test dependencies
npm run build
git diff --check
```

The tests cover direct assignments, API pagination, issue batching, missing users/issues, project-only time, site/date/issue ordering, unique custom-field headers, CSV safety, PDF structure/pagination/text folding, totals, account-cache isolation, and weekday/current-month calendar boundaries. `TZ=America/Los_Angeles npm test` checks date-only formatting outside UTC.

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
