import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareSites } from '../src/utils/sites.js';

const original = {
  title: 'Site A', url: 'https://example.test', apiKey: 'account-a',
  color: '#123456', filteredProjects: 'Ignore',
  user: { id: 11 }, issues: [{ id: 1 }], timeEntries: { '2026-09-01': [{ id: 1 }] },
};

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
