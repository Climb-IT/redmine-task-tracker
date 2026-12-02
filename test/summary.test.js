import test from 'node:test';
import assert from 'node:assert/strict';
import { formatHours, summarize } from '../src/utils/summary.js';

const item = (siteIndex, project, activity, hours) => ({
  siteIndex, siteLabel: `Site ${siteIndex + 1}`, project, activity, hours,
});

test('keeps same-named projects apart across sites and sums raw floats', () => {
  const summary = summarize([
    item(0, 'Internal', 'Meeting', 0.1),
    item(0, 'Internal', 'Meeting', 0.2),
    item(1, 'Internal', 'Meeting', 3),
  ]);
  assert.equal(summary.total, 3.3);
  assert.deepEqual(summary.sites.map((site) => [site.label, site.hours]), [['Site 1', 0.3], ['Site 2', 3]]);
  assert.deepEqual(summary.sites.map((site) => site.projects.map((project) => project.hours)), [[0.3], [3]]);
  // Only projects are reported; the panel and the PDF agree.
  assert.equal(Object.hasOwn(summary, 'activities'), false);
});

test('shares add up to exactly 100.0 per column', () => {
  const summary = summarize([
    item(0, 'A', 'Dev', 1), item(0, 'B', 'Dev', 1), item(0, 'C', 'Review', 1),
  ]);
  // Compare tenths: 33.4 + 33.3 + 33.3 is 99.999… in binary floating point.
  assert.equal(Math.round(summary.sites[0].projects.reduce((sum, project) => sum + project.share, 0) * 10), 1000);
  assert.deepEqual(summary.sites[0].projects.map((project) => project.share), [33.4, 33.3, 33.3]);

  const uneven = summarize([
    item(0, 'A', 'Dev', 2), item(0, 'B', 'Dev', 1),
  ]);
  assert.deepEqual(uneven.sites[0].projects.map((project) => project.share), [66.7, 33.3]);
});

test('drops empty and invalid hours and keeps sites in configuration order', () => {
  const summary = summarize([item(1, 'B', 'Dev', 2), item(0, 'A', 'Dev', 1), item(0, 'Zero', 'Dev', 0)]);
  assert.deepEqual(summary.sites.map((site) => site.index), [0, 1]);
  assert.deepEqual(summarize([]), { total: 0, sites: [] });
  assert.deepEqual(summarize(undefined), { total: 0, sites: [] });
  const bad = summarize([{ ...item(0, 'A', 'Dev', 1), hours: 'nope' }]);
  assert.equal(bad.total, 0);
});

test('shares are a percentage of the month, not of each site', () => {
  const summary = summarize([
    item(0, 'Small client', 'Dev', 2),
    item(1, 'Big client', 'Dev', 8),
  ]);
  // 2h out of a 10h month, not 100% of a 2h site.
  assert.deepEqual(summary.sites[0].projects.map((project) => project.share), [20]);
  assert.deepEqual(summary.sites[0].projects.map((project) => project.hours), [2]);
  assert.deepEqual(summary.sites.map((site) => site.share), [20, 80]);
});

test('hours are formatted for display without float noise', () => {
  assert.equal(formatHours(0.3333333333), '0.33');
  assert.equal(formatHours(3.3000000000000003), '3.3');
  assert.equal(formatHours(8), '8');
  assert.equal(formatHours(undefined), '0');
  const summary = summarize([{ ...item(0, 'A', 'Dev', 0.3333333) }]);
  assert.equal(summary.total, 0.3333333); // raw total stays exact for the footer
});
