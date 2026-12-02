import { arrayToCSV } from './csv.js';
import { EXPORT_FORMATS, sanitizeCsvDelimiter } from './formats.js';
import { mapWithConcurrency } from './concurrency.js';
import { summarize } from './summary.js';
import { buildTimesheetPDF } from './pdf.js';

const BASE_HEADERS = [
  { key: 'project', name: 'Project' },
  { key: 'spent_on', name: 'Date' },
  { key: 'user_id', name: 'User ID' },
  { key: 'user_fullname', name: 'Name' },
  { key: 'user_login', name: 'User Login' },
  { key: 'activity', name: 'Activity' },
  { key: 'issue_name', name: 'Issue' },
  { key: 'hours', name: 'Hours' },
];

// Billing bookkeeping columns the timesheet report never shows, in any format.
// Matched case-insensitively against the Redmine custom-field name.
const DROPPED_FIELDS = new Set(['payment performed class', 'invoiced', 'billable']);
const normalizeFieldName = (name) => String(name ?? '').trim().toLowerCase();

export function timesheetFilename(from, to, name, extension = 'csv') {
  const prefix = (name?.trim() || 'Timesheet')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/, '') || 'Timesheet';
  return `${prefix} (${from} - ${to}).${extension}`;
}

// Fetch the requested period rather than trusting a potentially stale browser cache.
// Dependencies are explicit so the full export flow can be tested without a browser.
export async function createTimesheet(sites, { from, to }, api, name, {
  formats = EXPORT_FORMATS,
  csvDelimiter = ',',
} = {}) {
  if (!sites.length) throw new Error('Configure a Redmine site before exporting.');
  const wanted = EXPORT_FORMATS.filter((format) => formats.includes(format));
  if (!wanted.length) throw new Error('Choose at least one export format: CSV or PDF.');

  const [users, timeEntries] = await Promise.all([
    api.loadUsers(sites),
    api.loadTimeEntries(sites, from, to),
  ]);
  const rows = [];
  const customFields = new Map();
  const warnings = [];
  let totalHours = 0;

  // Read the configured sites in order, then look issue subjects up for all of
  // them at once; the report itself is still built in configuration order.
  const prepared = sites.map((site, index) => {
    const user = users[index];
    if (!user?.id) {
      throw new Error(`Could not load your Redmine user for ${site.title || site.url}.`);
    }
    const entries = Object.values(timeEntries[index] || {}).flat()
      .filter((entry) => entry.spent_on >= from && entry.spent_on <= to)
      .sort((a, b) => a.spent_on.localeCompare(b.spent_on)
        || (Number(a.issue_id) || 0) - (Number(b.issue_id) || 0)
        || (Number(a.id) || 0) - (Number(b.id) || 0));
    const ids = [...new Set(entries.map((entry) => entry.issue_id).filter((id) => id != null))];
    return { site, user, entries, ids };
  });
  const summary = summarize(prepared.flatMap((item, index) => item.entries.map((entry) => ({
    siteIndex: index,
    siteLabel: item.site.title || item.site.url,
    project: entry.project,
    activity: entry.activity,
    hours: entry.hours,
  }))));

  const issueLists = await mapWithConcurrency(prepared, (item) =>
    (item.ids.length ? api.fetchIssuesByIds(item.site, item.ids) : Promise.resolve([])));

  for (const [index, { site, user, entries, ids }] of prepared.entries()) {
    const issuesById = new Map(issueLists[index].map((issue) => [Number(issue.id), issue]));
    const missingIds = ids.filter((id) => !issuesById.has(Number(id)));
    if (missingIds.length) {
      warnings.push(`${site.title || site.url}: issue details unavailable for ${missingIds.map((id) => `#${id}`).join(', ')}. Their time entries are still included.`);
    }

    for (const entry of entries) {
      const issue = issuesById.get(Number(entry.issue_id));
      const hours = Number(entry.hours);
      if (!Number.isFinite(hours) || entry.hours == null || entry.hours === '') {
        throw new Error(`Invalid hours on time entry ${entry.id ?? '(unknown)'} at ${site.title || site.url}.`);
      }
      const row = {
        project: entry.project,
        // Date-only Redmine values must not shift with the browser's timezone.
        spent_on: entry.spent_on.split('-').reverse().join('/'),
        user_id: user.id,
        user_fullname: [user.firstname, user.lastname].filter(Boolean).join(' '),
        user_login: user.login,
        activity: entry.activity,
        issue_name: entry.issue_id == null ? '' : `#${entry.issue_id}${issue?.subject ? ` ${issue.subject}` : ''}`,
        hours,
      };
      for (const field of entry.custom_fields || []) {
        if (DROPPED_FIELDS.has(normalizeFieldName(field.name))) continue;
        // Namespaced keys prevent custom fields like "hours" overwriting core data.
        if (!customFields.has(field.name)) customFields.set(field.name, `custom_${customFields.size}`);
        row[customFields.get(field.name)] = Array.isArray(field.value) ? field.value.join('; ') : field.value;
      }
      totalHours += hours;
      rows.push(row);
    }
  }

  if (!rows.length) throw new Error(`No time entries found for ${from} - ${to}.`);
  totalHours = Number(totalHours.toFixed(10));
  const reservedNames = new Set([...BASE_HEADERS.map((header) => header.name), 'Total (h)']);
  const headers = [
    ...BASE_HEADERS,
    ...Array.from(customFields, ([field, key]) => {
      let label = field;
      let suffix = 1;
      while (reservedNames.has(label)) {
        label = `${field} (custom field${suffix === 1 ? '' : ` ${suffix}`})`;
        suffix++;
      }
      reservedNames.add(label);
      return { key, name: label };
    }),
    { key: 'total_hours', name: 'Total (h)' },
  ];
  return {
    csv: wanted.includes('csv')
      ? arrayToCSV([...rows, { total_hours: totalHours }], headers, sanitizeCsvDelimiter(csvDelimiter))
      : undefined,
    // Both files come from the same fetched rows, so their contents always agree.
    pdf: wanted.includes('pdf')
      ? buildTimesheetPDF({
        headers,
        rows,
        totalHours,
        rowCount: rows.length,
        from,
        to,
        title: name?.trim() || 'Timesheet',
        summary,
      })
      : undefined,
    filename: timesheetFilename(from, to, name),
    pdfFilename: timesheetFilename(from, to, name, 'pdf'),
    summary,
    warnings,
    rowCount: rows.length,
    totalHours,
  };
}
