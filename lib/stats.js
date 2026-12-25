/** @returns {AsbChatStats} */
export function DEFAULT_STATS() {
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

/** @param {unknown} raw @returns {AsbChatStats} */
export function sanitizeStats(raw = {}) {
  const d = DEFAULT_STATS();
  const num = (/** @type {any} */ v) => Math.max(0, Math.floor(Number(v) || 0));
  const src = /** @type {Record<string, any>} */ (raw && typeof raw === 'object' ? raw : {});
  /** @type {Record<string, AsbDailyStats>} */
  const daily = {};
  if (src.daily && typeof src.daily === 'object') {
    for (const [day, val] of Object.entries(src.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !val || typeof val !== 'object') continue;
      daily[day] = {
        messages: num(/** @type {any} */ (val).messages),
        spam: num(/** @type {any} */ (val).spam),
        warns: num(/** @type {any} */ (val).warns),
        punishments: num(/** @type {any} */ (val).punishments),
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

/**
 * Обрезает дневную статистику, оставляя последние days дней.
 * @param {Record<string, AsbDailyStats> | null | undefined} daily
 * @param {number} [days]
 * @returns {Record<string, AsbDailyStats>}
 */
export function pruneDaily(daily, days = 14) {
  const cutoff = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  /** @type {Record<string, AsbDailyStats>} */
  const out = {};
  for (const [day, val] of Object.entries(daily || {})) {
    if (day >= cutoff) out[day] = /** @type {AsbDailyStats} */ (val);
  }
  return out;
}
