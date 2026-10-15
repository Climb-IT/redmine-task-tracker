import { arrayToCSV } from './csv.js';

const BASE_HEADERS = [
  { key: 'project', name: 'Project' },
  { key: 'spent_on', name: 'Date' },
  { key: 'user_id', name: 'User ID' },
  { key: 'user_fullname', name: 'Name' },
  { key: 'user_login', name: 'User Login' },
  { key: 'activity', name: 'Activity' },
  { key: 'issue_name', name: 'Issue' },
  { key: 'comments', name: 'Comments' },
  { key: 'hours', name: 'Hours' },
];

export function timesheetFilename(from, to, name) {
  const prefix = (name?.trim() || 'Timesheet')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/[. ]+$/, '') || 'Timesheet';
  return `${prefix} (${from} - ${to}).csv`;
}

// Fetch the requested period rather than trusting a potentially stale browser cache.
// Dependencies are explicit so the full export flow can be tested without a browser.
export async function createTimesheet(sites, { from, to }, api, name) {
  if (!sites.length) throw new Error('Configure a Redmine site before exporting.');

  const [users, timeEntries] = await Promise.all([
    api.loadUsers(sites),
    api.loadTimeEntries(sites, from, to),
  ]);
  const rows = [];
  const customFields = new Map();
  const warnings = [];
  let totalHours = 0;

  // Iterating sites, not network completion order, preserves configured site order.
  for (const [index, site] of sites.entries()) {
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
    const issues = ids.length ? await api.fetchIssuesByIds(site, ids) : [];
    const issuesById = new Map(issues.map((issue) => [Number(issue.id), issue]));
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
        comments: entry.comments,
        hours,
      };
      for (const field of entry.custom_fields || []) {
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
    csv: arrayToCSV([...rows, { total_hours: totalHours }], headers),
    filename: timesheetFilename(from, to, name),
    warnings,
    rowCount: rows.length,
    totalHours,
  };
}
