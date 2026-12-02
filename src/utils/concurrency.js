/**
 * Run `worker` over `items` with a bounded number of promises in flight. Results
 * are returned in input order regardless of completion order, so a report never
 * depends on which response arrived first.
 */
export async function mapWithConcurrency(items, worker, { concurrency = 4 } = {}) {
  const results = new Array(items.length);
  let next = 0;
  let failed = false;
  const lanes = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: lanes }, async () => {
    // After one failure no lane starts new work; only in-flight calls finish.
    while (!failed && next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }));
  return results;
}
