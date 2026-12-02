// "Recently logged" issues: the tickets a consultant bills every week but that
// Redmine never lists as direct assignments (umbrella/ops tickets).
//
// The month time cache is overwritten on every refresh, so it is not a history:
// this persisted list is the feature. It lives under its own storage key, keyed
// by site URL plus user id, because prepareSites rebuilds each site object on
// every Settings save and would wipe anything stored on it.

export const RECENT_LIMIT = 20;

export function recentKey(url, userId) {
  const base = String(url ?? '').trim().replace(/\/+$/, '');
  return `${base}|${userId ?? ''}`;
}

function sanitizeRecentItem(item) {
  if (!item || typeof item !== 'object') return null;
  const id = Number(item.id);
  if (!Number.isFinite(id)) return null;
  return {
    id,
    subject: typeof item.subject === 'string' ? item.subject : '',
    project: typeof item.project === 'string' ? item.project : '',
    lastUsed: /^\d{4}-\d{2}-\d{2}$/.test(item.lastUsed) ? item.lastUsed : '',
    // Remembered so a deleted issue is not refetched on every panel open.
    missing: item.missing === true,
  };
}

/** Stored lists come from older builds; keep only records the panel can render. */
export function sanitizeRecentIssues(value, { limit = RECENT_LIMIT } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  for (const [key, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue;
    const items = list.map(sanitizeRecentItem).filter(Boolean).slice(0, limit);
    if (items.length) result[key] = items;
  }
  return result;
}

/**
 * Merge a freshly loaded period into one site's list. `lastUsed` only moves
 * forward, so browsing an older month cannot rewrite history, and the list is
 * capped per site.
 */
export function mergeRecent(current, additions, { limit = RECENT_LIMIT } = {}) {
  const byId = new Map((current || []).map((item) => [Number(item.id), { ...item }]));
  for (const addition of additions || []) {
    const id = Number(addition?.id);
    if (!Number.isFinite(id)) continue;
    const existing = byId.get(id) || {};
    const lastUsed = [existing.lastUsed, addition.lastUsed].filter(Boolean).sort().at(-1) || '';
    const subject = addition.subject || existing.subject || '';
    byId.set(id, {
      id,
      subject,
      project: addition.project || existing.project || '',
      lastUsed,
      // A later lookup that returns a subject clears the marker; only stay
      // "missing" while nothing describes the issue.
      missing: !subject && (addition.missing === true || existing.missing === true),
    });
  }
  return [...byId.values()]
    .sort((a, b) => (b.lastUsed || '').localeCompare(a.lastUsed || '') || a.id - b.id)
    .slice(0, limit);
}

/** Rows shown in the panel: still relevant today, not directly assigned, matching the search. */
export function recentRows(list, { excludeIds = new Set(), query = '', fold = (value) => String(value ?? '').toLowerCase() } = {}) {
  const needle = fold(query).trim();
  return (list || []).filter((item) => {
    if (excludeIds.has(Number(item.id))) return false;
    if (!needle) return true;
    return fold(`#${item.id} ${item.id} ${item.subject} ${item.project}`).includes(needle);
  });
}
