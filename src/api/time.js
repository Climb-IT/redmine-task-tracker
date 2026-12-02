import { proxyUrl } from '../utils/api.js';
import { mapWithConcurrency } from '../utils/concurrency.js';

function serializeTimeEntry(timeEntry, site) {
  return {
    id: timeEntry.id,
    issue_id: timeEntry.issue?.id,
    url: timeEntry.issue?.id
      ? `${site.url}/issues/${timeEntry.issue.id}`
      : `${site.url}/projects/${timeEntry.project.id}/time_entries`,
    hours: timeEntry.hours,
    spent_on: timeEntry.spent_on,
    activity: timeEntry.activity.name,
    comments: timeEntry.comments,
    project: timeEntry.project.name,
    custom_fields: timeEntry.custom_fields,
  };
}

async function fetchTimeEntriesPage(site, from, to, offset, limit) {
  const response = await fetch(
    `${proxyUrl}${site.url}/time_entries.json?user_id=me&sort=updated_on:desc&from=${from}&to=${to}&offset=${offset}&limit=${limit}`,
    {
      headers: {
        'X-Redmine-API-Key': site.apiKey,
      },
    }
  );

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  const data = await response.json();
  const filteredProjects =
    site.filteredProjects?.split(',').map((p) => p.trim().toLowerCase()) || [];

  return {
    entries: (Array.isArray(data?.time_entries) ? data.time_entries : [])
      .filter((entry) => !filteredProjects.includes(entry.project.name.toLowerCase()))
      .map((entry) => serializeTimeEntry(entry, site)),
    total: Number(data?.total_count) || 0,
  };
}

async function fetchTimeEntries(site, from, to, limit = 100) {
  try {
    // Page 0 reports the total, so the remaining pages can go out together.
    const first = await fetchTimeEntriesPage(site, from, to, 0, limit);
    const count = Math.max(first.total, first.entries.length);
    const offsets = [];
    for (let offset = limit; offset < count; offset += limit) offsets.push(offset);
    const pages = await mapWithConcurrency(offsets, (offset) => fetchTimeEntriesPage(site, from, to, offset, limit));
    return [...first.entries, ...pages.flatMap((page) => page.entries)];
  } catch (error) {
    throw new Error(`Error fetching time entries from ${site.url}: ${error}`);
  }
}

export default async function loadTimeEntries(sites, from, to) {
  try {
    const promises = sites.map((site) => fetchTimeEntries(site, from, to));

    const results = await Promise.all(promises);

    // Group by date
    const timeEntriesByDate = results.map((entries) =>
      entries.reduce((acc, timeEntry) => {
        const date = timeEntry.spent_on;
        if (!acc[date]) {
          acc[date] = [];
        }
        acc[date].push(timeEntry);
        return acc;
      }, {})
    );

    return timeEntriesByDate;
  } catch (error) {
    throw error;
  }
}
