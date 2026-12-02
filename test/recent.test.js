import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeRecent, recentKey, recentRows, sanitizeRecentIssues, RECENT_LIMIT,
} from '../src/utils/recent.js';
import { foldForSearch } from '../src/utils/text.js';

test('recent lists are keyed by normalized site URL and user id', () => {
  assert.equal(recentKey('https://x.test/', 11), 'https://x.test|11');
  assert.equal(recentKey('  https://x.test//  ', 11), 'https://x.test|11');
  assert.notEqual(recentKey('https://x.test', 11), recentKey('https://x.test', 22));
});

test('sanitizes stored lists and drops unusable records', () => {
  assert.deepEqual(sanitizeRecentIssues(null), {});
  assert.deepEqual(sanitizeRecentIssues({ a: 'nope' }), {});
  const clean = sanitizeRecentIssues({
    'site|1': [
      { id: 3, subject: 'Fix', project: 'P', lastUsed: '2026-11-03' },
      { id: 'bad' },
      null,
      { id: 4, lastUsed: 'yesterday' },
    ],
  });
  assert.deepEqual(clean['site|1'], [
    { id: 3, subject: 'Fix', project: 'P', lastUsed: '2026-11-03', missing: false },
    { id: 4, subject: '', project: '', lastUsed: '', missing: false },
  ]);
});

test('merging keeps the newest lastUsed, caps the list and keeps subjects', () => {
  const current = [{ id: 1, subject: 'Old subject', project: 'P', lastUsed: '2026-10-31' }];
  const merged = mergeRecent(current, [
    { id: 1, lastUsed: '2026-09-01' }, // older period must not move the date back
    { id: 2, subject: 'New', lastUsed: '2026-11-05' },
  ]);
  assert.deepEqual(merged.map((item) => [item.id, item.lastUsed, item.subject]), [
    [2, '2026-11-05', 'New'],
    [1, '2026-10-31', 'Old subject'],
  ]);
  const many = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, lastUsed: `2026-11-${String(index + 1).padStart(2, '0')}` }));
  assert.equal(mergeRecent([], many).length, RECENT_LIMIT);
  assert.equal(mergeRecent([], many)[0].id, 30);
});

test('recent rows exclude direct assignments and match folded search text', () => {
  const list = [
    { id: 7, subject: 'Ședință de echipă', project: 'GenAI - AI Hub', lastUsed: '2026-11-03' },
    { id: 9, subject: 'Internal meeting', project: 'Internal', lastUsed: '2026-11-02' },
  ];
  assert.deepEqual(recentRows(list).map((item) => item.id), [7, 9]);
  assert.deepEqual(recentRows(list, { excludeIds: new Set([7]) }).map((item) => item.id), [9]);
  assert.deepEqual(recentRows(list, { query: 'sedinta', fold: foldForSearch }).map((item) => item.id), [7]);
  assert.deepEqual(recentRows(list, { query: '#9', fold: foldForSearch }).map((item) => item.id), [9]);
  assert.deepEqual(recentRows(list, { query: 'hub', fold: foldForSearch }).map((item) => item.id), [7]);
  assert.deepEqual(recentRows(list, { query: 'nothing', fold: foldForSearch }), []);
});

test('a later subject clears the missing marker', () => {
  const [item] = mergeRecent([{ id: 5, missing: true, lastUsed: '2026-10-01' }], [
    { id: 5, subject: 'Back again', lastUsed: '2026-11-01' },
  ]);
  assert.equal(item.missing, false);
  assert.equal(item.subject, 'Back again');
  // Still missing while nothing describes the issue.
  assert.equal(mergeRecent([{ id: 5, missing: true }], [{ id: 5, lastUsed: '2026-11-02' }])[0].missing, true);
});
