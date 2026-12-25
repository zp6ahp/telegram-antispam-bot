import type { AsbChatId, AsbChatStats, AsbStatField } from '@/types/domain.ts';
import { getJSON } from '../store.ts';
import { memLive, memSet, useRedis } from '../store/memory.ts';
import { redisCommand } from '../store/redis.ts';
import { sanitizeStats, pruneDaily, DEFAULT_STATS } from '../stats.ts';

const DAILY_FIELDS = new Set<string>(['messages', 'spam', 'warns', 'punishments']);
const STATS_FIELDS = new Set<string>(['messages', 'spam', 'warns', 'punishments', 'captchaPass', 'captchaFail']);

export async function getStats(chatId: AsbChatId): Promise<AsbChatStats> {
  return sanitizeStats((await getJSON<AsbChatStats>(`chat:stats:${chatId}`, null)) || DEFAULT_STATS());
}

function positiveDeltas(fields: Partial<Record<AsbStatField, number>>): [AsbStatField, number][] {
  const out: [AsbStatField, number][] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (!STATS_FIELDS.has(key)) continue;
    const delta = Math.trunc(Number(value) || 0);
    if (delta) out.push([key as AsbStatField, delta]);
  }
  return out;
}

function applyStatsDeltas(stats: AsbChatStats, deltas: [AsbStatField, number][], today: string): AsbChatStats {
  if (!stats.daily[today]) stats.daily[today] = { messages: 0, spam: 0, warns: 0, punishments: 0 };
  const day = stats.daily[today];
  for (const [key, delta] of deltas) {
    if (DAILY_FIELDS.has(key)) {
      const field = key as keyof typeof day;
      stats[field] = Math.max(0, stats[field] + delta);
      day[field] = Math.max(0, day[field] + delta);
    } else if (key === 'captchaPass' || key === 'captchaFail') {
      stats[key] = Math.max(0, stats[key] + delta);
    }
  }
  stats.daily = pruneDaily(stats.daily, 14);
  return stats;
}

/**
 * Атомарно обновляет счётчики в Redis одним Lua EVAL (без распределённой блокировки),
 * а в memory-режиме — синхронным read-modify-write без await между чтением и записью.
 * Формат хранения остаётся прежним JSON-объектом `chat:stats:<chatId>`.
 */
const BUMP_STATS_LUA = `
local key = KEYS[1]
local today = ARGV[1]
local cutoff = ARGV[2]
local raw = redis.call('GET', key)
local stats = {}
if raw then
  local ok, decoded = pcall(cjson.decode, raw)
  if ok and type(decoded) == 'table' then stats = decoded end
end
local function to_int(v)
  local n = tonumber(v)
  if not n or n < 0 then return 0 end
  return math.floor(n)
end
local daily = stats['daily']
if type(daily) ~= 'table' then daily = {} end
local day = daily[today]
if type(day) ~= 'table' then day = {} end
local daily_fields = { messages = true, spam = true, warns = true, punishments = true }
for i = 3, #ARGV, 2 do
  local field = ARGV[i]
  local delta = tonumber(ARGV[i + 1]) or 0
  if delta ~= 0 then
    local nv = to_int(stats[field]) + delta
    if nv < 0 then nv = 0 end
    stats[field] = nv
    if daily_fields[field] then
      local dv = to_int(day[field]) + delta
      if dv < 0 then dv = 0 end
      day[field] = dv
    end
  end
end
daily[today] = day
local pruned = {}
for d, v in pairs(daily) do
  if type(d) == 'string' and d >= cutoff then pruned[d] = v end
end
stats['daily'] = pruned
local encoded = cjson.encode(stats)
redis.call('SET', key, encoded)
return encoded
`;

export async function bumpStats(
  chatId: AsbChatId,
  fields: Partial<Record<AsbStatField, number>> = {}
): Promise<AsbChatStats> {
  const key = `chat:stats:${String(chatId)}`;
  const deltas = positiveDeltas(fields);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const cutoff = new Date(now - 13 * 86400000).toISOString().slice(0, 10);

  if (!useRedis()) {
    const raw = memLive(key)?.value;
    let parsed: unknown = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    const next = applyStatsDeltas(sanitizeStats(parsed || DEFAULT_STATS()), deltas, today);
    memSet(key, JSON.stringify(next));
    return next;
  }

  const args: (string | number)[] = ['EVAL', BUMP_STATS_LUA, '1', key, today, cutoff];
  for (const [field, delta] of deltas) args.push(field, delta);
  const encoded = await redisCommand<unknown>(args);
  let parsed: unknown = encoded;
  if (typeof encoded === 'string') {
    try {
      parsed = JSON.parse(encoded);
    } catch {
      parsed = null;
    }
  }
  return sanitizeStats(parsed || DEFAULT_STATS());
}
