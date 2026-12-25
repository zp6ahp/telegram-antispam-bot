/** Выполняет worker для элементов с ограничением параллелизма, сохраняя порядок результатов. */
export async function mapLimit<T, R>(
  items: Iterable<T> | null | undefined,
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const list = items ? Array.from(items) : [];
  const max = Math.max(1, Number(limit) || 1);
  const results: R[] = new Array(list.length);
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
