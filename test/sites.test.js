import test from 'node:test';
import assert from 'node:assert/strict';
import { incompleteSites, prepareSites, sanitizeSites } from '../src/utils/sites.js';

const original = {
  title: 'Site A', url: 'https://example.test', apiKey: 'account-a',
  color: '#123456', filteredProjects: 'Ignore',
  user: { id: 11 }, issues: [{ id: 1 }], timeEntries: { '2026-09-01': [{ id: 1 }] },
};


test('cached sites from an older build are normalized before rendering', () => {
  // A stored site whose issues cache is an object used to crash the panel with
  // "e.filter is not a function" as soon as the Issues tab rendered.
  const [site] = sanitizeSites([
    { ...original, issues: { issues: [] }, timeEntries: ['2026-09-01'], user: 'me' },
    null,
    { ...original, issues: [{ id: 1 }, null], timeEntries: null, user: { id: 11 } },
  ]);
  assert.deepEqual(site.issues, []);
  assert.deepEqual(site.timeEntries, {});
  assert.equal(site.user, undefined);
  assert.equal(site.apiKey, 'account-a'); // Configuration is preserved.
  assert.equal(site.title, 'Site A');
  assert.deepEqual(sanitizeSites(undefined), []);
  assert.deepEqual(sanitizeSites({ sites: [] }), []);

  const [second] = sanitizeSites([{ ...original, issues: [{ id: 1 }, null], timeEntries: null }]);
  assert.deepEqual(second.issues, [{ id: 1 }]);
  assert.deepEqual(second.timeEntries, {});
  assert.deepEqual(second.user, { id: 11 });

  // Time calls .map on every day bucket, so a broken bucket must not survive.
  const [third] = sanitizeSites([{
    ...original,
    timeEntries: {
      '2026-09-01': [{ id: 1 }],
      '2026-09-02': 'oops',
      '2026-09-03': [null, { id: 3 }],
      '2026-09-04': null,
    },
  }]);
  assert.deepEqual(third.timeEntries, { '2026-09-01': [{ id: 1 }], '2026-09-03': [{ id: 3 }] });
});

test('consecutive saves after changing accounts never restore the draft account caches', () => {
  const draft = { ...original, apiKey: 'account-b' };
  const first = prepareSites([draft], [original]);
  assert.equal(first[0].user, undefined);
  assert.deepEqual(first[0].issues, []);
  assert.deepEqual(first[0].timeEntries, {});
  const second = prepareSites([draft], first);
  assert.deepEqual(second, first);
  assert.equal(draft.user.id, 11); // The still-open draft remains stale intentionally.
});

test('saving a stale draft after refresh preserves the latest saved account data', () => {
  const latest = { ...original, user: { id: 22 }, issues: [{ id: 2 }], timeEntries: { '2026-09-02': [{ id: 2 }] } };
  const [saved] = prepareSites([{ ...original, title: 'Renamed' }], [latest]);
  assert.equal(saved.title, 'Renamed');
  assert.equal(saved.user.id, 22);
  assert.deepEqual(saved.issues, latest.issues);
  assert.deepEqual(saved.timeEntries, latest.timeEntries);
});

test('normalizes valid configuration, preserves site order, and drops incomplete sites', () => {
  const second = { ...original, url: 'https://second.example.test', apiKey: 'second', user: { id: 33 } };
  const sites = prepareSites([
    { ...second, url: ' https://second.example.test/ ', apiKey: ' second ' },
    { ...original, url: ' https://example.test/// ' },
    { url: 'https://invalid.example.test', apiKey: ' ' },
    { url: '', apiKey: 'key' },
  ], [original, second]);
  assert.deepEqual(sites.map((s) => s.url), [second.url, original.url]);
  assert.equal(sites[0].user.id, 33);
  assert.equal(sites[1].user.id, 11);
  assert.equal(sites[0].apiKey, 'second');
});

test('changing a site URL also discards cached user, issues and time', () => {
  const [site] = prepareSites([{ ...original, url: 'https://different.example.test' }], [original]);
  assert.equal(site.user, undefined);
  assert.deepEqual(site.issues, []);
  assert.deepEqual(site.timeEntries, {});
});

test('reports typed-in sites that cannot be saved instead of dropping them silently', () => {
  assert.deepEqual(incompleteSites(undefined), []);
  assert.deepEqual(incompleteSites([{ title: '', url: '', apiKey: '' }]), []); // untouched blank row
  const drafts = [
    original,
    { title: 'Half done', url: '', apiKey: '' },
    { title: '', url: 'https://new.example.test', apiKey: '  ' },
    { title: '', url: '   ', apiKey: 'key' },
    null,
  ];
  assert.deepEqual(incompleteSites(drafts).map((site) => site.title || site.url), ['Half done', 'https://new.example.test', '   ']);
});
