/**
 * Выполняет worker для элементов с ограничением параллелизма, сохраняя порядок результатов.
 * @template T
 * @template R
 * @param {Iterable<T> | null | undefined} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
export async function mapLimit(items, limit, worker) {
  const list = items ? Array.from(items) : [];
  const max = Math.max(1, Number(limit) || 1);
  /** @type {R[]} */
  const results = new Array(list.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(max, list.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= list.length) break;
      results[index] = await worker(list[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}
