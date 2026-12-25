import { incMetric, startTimer } from '../metrics.ts';
import { getStorageConfig } from '../config.ts';

export type RedisArg = string | number | boolean;

interface RedisPipelineItem {
  error?: unknown;
  result?: unknown;
}

export async function redisPipeline(commands: RedisArg[][]): Promise<unknown[]> {
  incMetric('redis.commands', commands.length);
  const stopTimer = startTimer('redis.pipeline_ms');
  try {
    return await redisPipelineInner(commands);
  } catch (error) {
    incMetric('redis.errors');
    throw error;
  } finally {
    stopTimer();
  }
}

async function redisPipelineInner(commands: RedisArg[][]): Promise<unknown[]> {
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
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error('Redis: неожиданный ответ');
  return data.map((item, i) => {
    if (item && typeof item === 'object' && (item as RedisPipelineItem).error) {
      throw new Error(`Redis ${String(commands[i][0])} error: ${String((item as RedisPipelineItem).error)}`);
    }
    return item && typeof item === 'object' ? ((item as RedisPipelineItem).result ?? null) : null;
  });
}

export async function redisCommand<T = unknown>(command: RedisArg[]): Promise<T> {
  const [result] = await redisPipeline([command]);
  return result as T;
}
