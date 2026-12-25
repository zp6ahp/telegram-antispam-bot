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

/** @param {any} [raw] @returns {any} */
export function sanitizeStats(raw = {}) {
  const d = DEFAULT_STATS();
  const num = (/** @type {any} */ v) => Math.max(0, Math.floor(Number(v) || 0));
  /** @type {Record<string, any>} */
  const daily = {};
  if (raw && raw.daily && typeof raw.daily === 'object') {
    for (const [day, val] of Object.entries(raw.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !val || typeof val !== 'object') continue;
      daily[day] = {
        messages: num(val.messages),
        spam: num(val.spam),
        warns: num(val.warns),
        punishments: num(val.punishments),
      };
    }
  }
  return {
    messages: num(raw?.messages),
    spam: num(raw?.spam),
    warns: num(raw?.warns),
    punishments: num(raw?.punishments),
    captchaPass: num(raw?.captchaPass),
    captchaFail: num(raw?.captchaFail),
    daily,
  };
}

/** Обрезает дневную статистику, оставляя последние days дней. */
export function pruneDaily(/** @type {any} */ daily, days = 14) {
  const cutoff = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  /** @type {Record<string, any>} */
  const out = {};
  for (const [day, val] of Object.entries(daily || {})) {
    if (day >= cutoff) out[day] = val;
  }
  return out;
}
