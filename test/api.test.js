import test from 'node:test';
import assert from 'node:assert/strict';
import loadUsers from '../src/api/user.js';
import loadIssues, { directlyAssignedIssues, fetchIssuesByIds } from '../src/api/issues.js';
import loadTimeEntries from '../src/api/time.js';

const site = { url: 'https://redmine.example.test', apiKey: 'fixture-key' };
function respond(t, handler) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: new URL(url), options });
    return { ok: true, json: async () => handler(new URL(url), options) };
  });
  return calls;
}
const timeEntry = (id, issue, project = 'Example') => ({
  id, issue, project: { id: 7, name: project }, user: { id: 11, name: 'Current user' },
  hours: 2, spent_on: '2026-09-01', activity: { name: 'Development' }, comments: '',
});

test('loads current user with the configured API key', async (t) => {
  const calls = respond(t, () => ({ user: { id: 11, firstname: 'Test', lastname: 'User', login: 'test' } }));
  assert.equal((await loadUsers([site]))[0].id, 11);
  assert.equal(calls[0].url.pathname, '/my/account.json');
  assert.equal(calls[0].options.headers['X-Redmine-API-Key'], site.apiKey);
});

test('direct assignment excludes groups, other users and unassigned issues, including cached data', () => {
  const issues = [
    { id: 1, assigned_to: { id: 11 } },
    { id: 2, assigned_to: { id: 99 } },
    { id: 3 },
  ];
  assert.deepEqual(directlyAssignedIssues(issues, '11').map((i) => i.id), [1]);
  assert.deepEqual(directlyAssignedIssues(issues, undefined), []);
  // A cache written by an older build may hold an object, which must not crash the view.
  assert.deepEqual(directlyAssignedIssues({ issues }, '11'), []);
  assert.deepEqual(directlyAssignedIssues(undefined, '11'), []);
  assert.deepEqual(directlyAssignedIssues(undefined, 11), []);
  // A cached entry can be null after a partial write.
  assert.deepEqual(directlyAssignedIssues([null, ...issues], '11').map((i) => i.id), [1]);
});

test('issues query uses each site user ID and filters every page defensively', async (t) => {
  const calls = respond(t, (url) => {
    const offset = Number(url.searchParams.get('offset'));
    return { total_count: 101, issues: offset ? [{ id: 3, assigned_to: { id: 11 } }] : [
      { id: 1, assigned_to: { id: 11 } }, { id: 2, assigned_to: { id: 99 } },
    ] };
  });
  const result = await loadIssues([site], [{ id: 11 }]);
  assert.deepEqual(result[0].map((i) => i.id), [1, 3]);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.url.searchParams.get('assigned_to_id') === '11'));
});

test('time entries without issues are kept and link to their project', async (t) => {
  respond(t, () => ({ total_count: 2, time_entries: [timeEntry(1, undefined), timeEntry(2, { id: 42 })] }));
  const [entries] = await loadTimeEntries([site], '2026-09-01', '2026-09-30');
  assert.equal(entries['2026-09-01'].length, 2);
  assert.equal(entries['2026-09-01'][0].issue_id, undefined);
  assert.equal(entries['2026-09-01'][0].url, `${site.url}/projects/7/time_entries`);
  assert.equal(entries['2026-09-01'][1].url, `${site.url}/issues/42`);
});

test('excluded project names are trimmed/case-insensitive even for project-only time', async (t) => {
  respond(t, () => ({ total_count: 3, time_entries: [timeEntry(1, undefined, 'Ignore'), timeEntry(2, { id: 42 }, 'IGNORE'), timeEntry(3, undefined, 'Keep')] }));
  const [entries] = await loadTimeEntries([{ ...site, filteredProjects: ' ignore, Other ' }], '2026-09-01', '2026-09-30');
  assert.deepEqual(entries['2026-09-01'].map((e) => e.id), [3]);
});

test('time loading paginates before grouping and preserves the selected range', async (t) => {
  const calls = respond(t, (url) => ({
    total_count: 101,
    time_entries: [timeEntry(Number(url.searchParams.get('offset')) + 1, { id: 42 })],
  }));
  const [entries] = await loadTimeEntries([site], '2026-09-01', '2026-09-30');
  assert.equal(entries['2026-09-01'].length, 2);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(({ url }) => url.searchParams.get('from') === '2026-09-01' && url.searchParams.get('to') === '2026-09-30' && url.searchParams.get('user_id') === 'me'));
});

test('empty issue IDs never accidentally fetch all issues', async (t) => {
  const calls = respond(t, () => { throw new Error('Should not request'); });
  assert.deepEqual(await fetchIssuesByIds(site, []), []);
  assert.equal(calls.length, 0);
});

test('fetches remaining pages together and keeps them in order', async (t) => {
  const calls = respond(t, (url) => {
    const offset = Number(url.searchParams.get('offset') || 0);
    const limit = Number(url.searchParams.get('limit') || 100);
    return {
      total_count: 250,
      issues: Array.from({ length: Math.min(limit, 250 - offset) }, (_, index) => ({
        id: offset + index + 1,
        assigned_to: { id: 11 },
      })),
    };
  });
  const issues = await loadIssues([site], [{ id: 11 }]);
  assert.equal(issues[0].length, 250);
  assert.deepEqual(issues[0].slice(0, 2).map((issue) => issue.id), [1, 2]);
  assert.equal(issues[0].at(-1).id, 250);
  // page 0 first (it carries total_count), then the remaining offsets
  assert.deepEqual(calls.map((call) => Number(call.url.searchParams.get('offset'))), [0, 100, 200]);
});

test('a non-list issue body degrades to an empty batch instead of throwing', async (t) => {
  respond(t, () => null);
  assert.deepEqual(await fetchIssuesByIds(site, [7]), []);
  respond(t, () => ({}));
  assert.deepEqual(await fetchIssuesByIds(site, [7]), []);
});

test('issue lookup deduplicates and chunks large ID lists, including closed issues', async (t) => {
  const calls = respond(t, (url) => ({ total_count: 0, issues: url.searchParams.get('issue_id').split(',').map((id) => ({ id: Number(id) })) }));
  const ids = Array.from({ length: 201 }, (_, i) => i + 1);
  const result = await fetchIssuesByIds(site, [...ids, 1, undefined]);
  assert.deepEqual(result.map((i) => i.id), ids);
  assert.deepEqual(calls.map(({ url }) => url.searchParams.get('issue_id').split(',').length), [100, 100, 1]);
  assert.ok(calls.every(({ url }) => url.searchParams.get('status_id') === '*'));
});

test('HTTP failures retain the affected site context', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 403 }));
  await assert.rejects(loadUsers([site]), /redmine\.example\.test.*403/);
  await assert.rejects(loadTimeEntries([site], '2026-09-01', '2026-09-30'), /redmine\.example\.test.*403/);
  await assert.rejects(fetchIssuesByIds(site, [42]), /redmine\.example\.test.*403/);
});
