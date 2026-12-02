// Hours summary shared by the Time tab and the PDF. Both callers feed raw
// entries, never the formatted rows: there the site is gone and dates are
// already dd/mm/yyyy. Projects only: the panel and the report show the same
// breakdown, so there is nothing to reconcile.

const clean = (value) => Number(Number(value).toFixed(10));

/** Hours as shown in the panel and the PDF: at most two decimals. */
export function formatHours(value) {
  return String(Math.round((Number(value) || 0) * 100) / 100);
}

/**
 * Percentages are rounded with the largest-remainder method so a column of
 * shares adds up to exactly 100.0 instead of 99.9.
 */
function withShares(entries, precision = 1) {
  const total = entries.reduce((sum, entry) => sum + entry.hours, 0);
  if (total <= 0) return entries.map((entry) => ({ ...entry, share: 0 }));
  const scale = 10 ** precision;
  const exact = entries.map((entry) => (entry.hours / total) * 100 * scale);
  const floors = exact.map(Math.floor);
  let missing = 100 * scale - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, remainder: value - floors[index] }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of order) {
    if (missing <= 0) break;
    floors[index] += 1;
    missing -= 1;
  }
  return entries.map((entry, index) => ({ ...entry, share: floors[index] / scale }));
}

/**
 * Group one period's raw entries by site (then project) and by activity.
 * Sites are keyed by their index, not title: titles can be blank or duplicated,
 * and two sites may each have a project called "Internal".
 */
export function summarize(items, { precision = 1 } = {}) {
  const bySite = new Map();

  for (const item of items || []) {
    const hours = Number(item.hours);
    if (!Number.isFinite(hours) || hours === 0) continue;
    const siteIndex = item.siteIndex ?? 0;
    if (!bySite.has(siteIndex)) {
      bySite.set(siteIndex, { index: siteIndex, label: item.siteLabel || `Site ${siteIndex + 1}`, projects: new Map() });
    }
    const site = bySite.get(siteIndex);
    const project = item.project || '(no project)';
    site.projects.set(project, clean((site.projects.get(project) || 0) + hours));
  }

  const sites = [...bySite.values()]
    .sort((a, b) => a.index - b.index)
    .map((site) => ({
      index: site.index,
      label: site.label,
      projects: [...site.projects.entries()]
        .map(([name, hours]) => ({ name, hours }))
        .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name)),
    }))
    .filter((site) => site.projects.length);

  // Shares are a percentage of the whole month, not of each site: a 2h project on
  // a site that logged 4h is 2% of a 160h month, not 50%.
  const flat = [];
  for (const site of sites) {
    for (const project of site.projects) flat.push({ site, project });
  }
  const sharedProjects = withShares(flat.map(({ project }) => ({ name: project.name, hours: project.hours })), precision);
  sharedProjects.forEach((entry, index) => {
    flat[index].project.share = entry.share;
  });

  const siteShares = withShares(sites.map((site) => ({
    name: site.label,
    hours: clean(site.projects.reduce((sum, project) => sum + project.hours, 0)),
  })), precision);
  sites.forEach((site, index) => {
    site.hours = siteShares[index].hours;
    site.share = siteShares[index].share;
  });

  return {
    total: clean(sites.reduce((sum, site) => sum + site.hours, 0)),
    sites,
  };
}

/** Share as shown in the panel: whole percentages, with `<1%` instead of `0%`. */
export function formatShare(share) {
  return share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`;
}
