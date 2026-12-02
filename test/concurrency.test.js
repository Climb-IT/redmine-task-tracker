import test from 'node:test';
import assert from 'node:assert/strict';
import { mapWithConcurrency } from '../src/utils/concurrency.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('keeps input order even when later items finish first', async () => {
  const items = [30, 10, 20, 5];
  const results = await mapWithConcurrency(items, async (delay, index) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    return index;
  }, { concurrency: 4 });
  assert.deepEqual(results, [0, 1, 2, 3]);
});

test('never runs more workers than the limit', async () => {
  let active = 0;
  let peak = 0;
  await mapWithConcurrency(Array.from({ length: 12 }, (_, index) => index), async () => {
    active += 1;
    peak = Math.max(peak, active);
    await tick();
    active -= 1;
    return null;
  }, { concurrency: 3 });
  assert.ok(peak <= 3, `peak concurrency was ${peak}`);
});

test('handles empty input and a single item', async () => {
  assert.deepEqual(await mapWithConcurrency([], async () => 1), []);
  assert.deepEqual(await mapWithConcurrency(['a'], async (value) => value.toUpperCase()), ['A']);
});

test('stops pulling new work once a lane fails', async () => {
  let started = 0;
  await assert.rejects(
    mapWithConcurrency(Array.from({ length: 20 }, (_, index) => index), async (item) => {
      started += 1;
      if (item === 1) throw new Error('boom');
      await tick();
      return item;
    }, { concurrency: 2 }),
    /boom/,
  );
  await tick();
  assert.ok(started <= 4, `started ${started} of 20 items after a failure`);
});
