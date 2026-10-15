function normalizedUrl(url) {
  return url?.trim().replace(/\/+$/, '') || '';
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
