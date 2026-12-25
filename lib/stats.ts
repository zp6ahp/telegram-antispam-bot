import type { AsbChatStats, AsbDailyStats } from '@/types/domain.ts';
export function DEFAULT_STATS(): AsbChatStats {
  return {
    messages: 0,
    spam: 0,
    warns: 0,
    punishments: 0,
    captchaPass: 0,
    captchaFail: 0,
    daily: {},
  };
}

export function sanitizeStats(raw: unknown = {}): AsbChatStats {
  const num = (value: unknown): number => Math.max(0, Math.floor(Number(value) || 0));
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const daily: Record<string, AsbDailyStats> = {};
  if (src.daily && typeof src.daily === 'object') {
    for (const [day, val] of Object.entries(src.daily as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !val || typeof val !== 'object') continue;
      const item = val as Record<string, unknown>;
      daily[day] = {
        messages: num(item.messages),
        spam: num(item.spam),
        warns: num(item.warns),
        punishments: num(item.punishments),
      };
    }
  }
  return {
    messages: num(src.messages),
    spam: num(src.spam),
    warns: num(src.warns),
    punishments: num(src.punishments),
    captchaPass: num(src.captchaPass),
    captchaFail: num(src.captchaFail),
    daily,
  };
}

/** Обрезает дневную статистику, оставляя последние days дней. */
export function pruneDaily(
  daily: Record<string, AsbDailyStats> | null | undefined,
  days = 14
): Record<string, AsbDailyStats> {
  const cutoff = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const out: Record<string, AsbDailyStats> = {};
  for (const [day, val] of Object.entries(daily || {})) {
    if (day >= cutoff) out[day] = val;
  }
  return out;
}
