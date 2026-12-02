import { proxyUrl } from '../utils/api.js';
import { mapWithConcurrency } from '../utils/concurrency.js';

export function directlyAssignedIssues(issues, userId) {
  if (userId == null || !Array.isArray(issues)) return [];
  return issues.filter((issue) => issue?.assigned_to?.id != null
    && String(issue.assigned_to.id) === String(userId));
}

function serializeIssue(issue, site) {
  return {
    ...issue,
  };
}

async function fetchIssuesPage(site, userId, offset, limit) {
  const response = await fetch(
    `${proxyUrl}${site.url}/issues.json?assigned_to_id=${
      userId || 'me'
    }&sort=priority:desc,status:desc,updated_on:desc&limit=${limit}&offset=${offset}`,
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
  // A proxy or Redmine error page can answer with a null or non-list body.
  return {
    issues: (Array.isArray(data?.issues) ? data.issues : [])
      .map((issue) => serializeIssue(issue, site)),
    total: Number(data?.total_count) || 0,
  };
}

async function fetchIssues(site, userId, limit = 100) {
  try {
    // Page 0 reports the total, so the remaining pages can go out together.
    const first = await fetchIssuesPage(site, userId, 0, limit);
    const offsets = pageOffsets(first.total, first.issues.length, limit);
    const pages = await mapWithConcurrency(offsets, (offset) => fetchIssuesPage(site, userId, offset, limit));
    return [...first.issues, ...pages.flatMap((page) => page.issues)];
  } catch (error) {
    throw new Error(`Error fetching issues from ${site.url}: ${error}`);
  }
}

async function fetchIssueBatchPage(site, ids, offset, limit) {
  const response = await fetch(
    `${proxyUrl}${site.url}/issues.json?issue_id=${ids.join(
      ','
    )}&status_id=*&limit=${limit}&offset=${offset}&`,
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
  return {
    issues: Array.isArray(data?.issues) ? data.issues : [],
    total: Number(data?.total_count) || 0,
  };
}

async function fetchIssueBatch(site, ids, limit = 100) {
  try {
    const first = await fetchIssueBatchPage(site, ids, 0, limit);
    const offsets = pageOffsets(first.total, first.issues.length, limit);
    const pages = await mapWithConcurrency(offsets, (offset) => fetchIssueBatchPage(site, ids, offset, limit));
    return [...first.issues, ...pages.flatMap((page) => page.issues)];
  } catch (error) {
    throw new Error(`Error fetching issues from ${site.url}: ${error}`);
  }
}

function pageOffsets(total, firstCount, limit) {
  const count = Math.max(total, firstCount);
  const offsets = [];
  for (let offset = limit; offset < count; offset += limit) offsets.push(offset);
  return offsets;
}

export async function fetchIssuesByIds(site, ids) {
  const uniqueIds = [...new Set(ids.filter((id) => id != null))];
  // Keep URLs bounded for large timesheets. Empty IDs must not request all issues.
  const chunks = [];
  for (let start = 0; start < uniqueIds.length; start += 100) {
    chunks.push(uniqueIds.slice(start, start + 100));
  }
  const batches = await mapWithConcurrency(chunks, (chunk) => fetchIssueBatch(site, chunk));
  return batches.flat();
}

export default async function loadIssues(sites, users = []) {
  try {
    const promises = sites.map((site, index) =>
      fetchIssues(site, users[index]?.id).then((issues) =>
        directlyAssignedIssues(issues, users[index]?.id)
      )
    );

    const results = await Promise.all(promises);

    return results;
  } catch (error) {
    throw error;
  }
}
