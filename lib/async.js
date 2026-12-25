/** Выполняет worker для элементов с ограничением параллелизма, сохраняя порядок результатов. */
export async function mapLimit(/** @type {any} */ items, /** @type {any} */ limit, /** @type {any} */ worker) {
  const list = Array.from(items || []);
  const max = Math.max(1, Number(limit) || 1);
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
