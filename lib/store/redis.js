import { getStorageConfig } from '../config.js';

export async function redisPipeline(/** @type {any} */ commands) {
  const c = getStorageConfig();
  const res = await fetch(`${c.redisUrl.replace(/\/+$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${c.redisToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Redis HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Redis: неожиданный ответ');
  return data.map((item, i) => {
    if (item && item.error) {
      throw new Error(`Redis ${commands[i][0]} error: ${item.error}`);
    }
    return item ? item.result : null;
  });
}

export async function redisCommand(/** @type {any} */ command) {
  const [result] = await redisPipeline([command]);
  return result;
}
