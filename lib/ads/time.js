/** @type {Record<string, number>} */
const WEEKDAY_TO_ISO = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function isValidTimeZone(/** @type {any} */ tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function tzParts(/** @type {any} */ ts, /** @type {any} */ timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  /** @type {Record<string, string>} */
  const parts = {};
  for (const p of fmt.formatToParts(new Date(ts))) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAY_TO_ISO[parts.weekday] || 1,
  };
}

/** UTC-время, соответствующее локальным дате/времени в часовом поясе timeZone. */
function zonedToUtc(/** @type {any} */ y, /** @type {any} */ m, /** @type {any} */ d, /** @type {any} */ hh, /** @type {any} */ mm, /** @type {any} */ timeZone) {
  const target = Date.UTC(y, m - 1, d, hh, mm, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = asUtc - guess;
    const next = target - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

function parseTime(/** @type {any} */ value) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (!m) return [12, 0];
  return [Number(m[1]), Number(m[2])];
}

function nextDaily(/** @type {any} */ schedule, /** @type {any} */ fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add < 4; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 86400000;
}

function nextWeekly(/** @type {any} */ schedule, /** @type {any} */ fromTs) {
  const tz = isValidTimeZone(schedule.timezone) ? schedule.timezone : 'UTC';
  const days = Array.isArray(schedule.days) ? schedule.days : [];
  const [hh, mm] = parseTime(schedule.time);
  const p = tzParts(fromTs, tz);
  for (let add = 0; add <= 8; add++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + add));
    const iso = base.getUTCDay() || 7;
    if (!days.includes(iso)) continue;
    const cand = zonedToUtc(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      hh,
      mm,
      tz
    );
    if (cand > fromTs) return cand;
  }
  return fromTs + 7 * 86400000;
}

/** Следующий момент запуска расписания строго после fromTs. */
export function computeNextRun(/** @type {any} */ schedule, fromTs = Date.now()) {
  const s = schedule || {};
  if (s.type === 'once') return Math.max(0, Number(s.runAt) || 0);
  if (s.type === 'interval') {
    const hours = Math.max(1, Math.min(168, Number(s.intervalHours) || 24));
    return fromTs + hours * 3600000;
  }
  if (s.type === 'weekly') return nextWeekly(s, fromTs);
  return nextDaily(s, fromTs);
}

