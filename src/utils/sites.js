// Cached Redmine payloads were written by older builds and may have any shape.
// The panel renders straight from storage, so normalize once at hydration
// instead of trusting whatever was saved months ago.
// Time renders each day bucket with `.map`, so every bucket must be a list of
// entry objects even when the cache was written by an older or broken build.
function sanitizeTimeEntries(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entries]) => Array.isArray(entries))
      .map(([day, entries]) => [day, entries.filter((entry) => entry && typeof entry === 'object')]),
  );
}

export function sanitizeSites(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((site) => site && typeof site === 'object')
    .map((site) => ({
      ...site,
      user: site.user && typeof site.user === 'object' ? site.user : undefined,
      issues: Array.isArray(site.issues)
        ? site.issues.filter((issue) => issue && typeof issue === 'object')
        : [],
      timeEntries: sanitizeTimeEntries(site.timeEntries),
    }));
}

function normalizedUrl(url) {
  return url?.trim().replace(/\/+$/, '') || '';
}

/**
 * Draft rows that the user typed into but that cannot be saved: a site needs
 * both a URL and an API key. Reporting them beats silently dropping the row.
 */
export function incompleteSites(drafts) {
  if (!Array.isArray(drafts)) return [];
  return drafts.filter((site) => site && typeof site === 'object'
    && Boolean(String(site.title ?? '').trim() || String(site.url ?? '').trim() || String(site.apiKey ?? '').trim())
    && !(normalizedUrl(site.url) && site.apiKey?.trim()));
}

// A settings draft owns configuration only, never cached account data. Read
// caches from the current store, including data refreshed while the form is open.
export function prepareSites(drafts, savedSites) {
  return drafts
    .filter((site) => normalizedUrl(site.url) && site.apiKey?.trim())
    .map((site) => {
      const url = normalizedUrl(site.url);
      const apiKey = site.apiKey.trim();
      const saved = savedSites.find((candidate) =>
        normalizedUrl(candidate.url) === url && candidate.apiKey?.trim() === apiKey
      );
      return {
        title: site.title,
        url,
        apiKey,
        color: site.color,
        filteredProjects: site.filteredProjects,
        user: saved?.user,
        issues: saved?.issues || [],
        timeEntries: saved?.timeEntries || {},
      };
    });
}
