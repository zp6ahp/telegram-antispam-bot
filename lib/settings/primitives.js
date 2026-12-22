export function toBool(v, fb) {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === '1' || v === 'on') return true;
  if (v === 'false' || v === 0 || v === '0' || v === 'off') return false;
  return fb;
}

export function toNum(v, min, max, fb) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return fb;
  return Math.min(max, Math.max(min, n));
}

export function toInt(v, min, max, fb) {
  return Math.round(toNum(v, min, max, fb));
}

export function toStr(v, fb, maxLen = 4000) {
  if (typeof v !== 'string') return fb;
  return v.replace(/\r\n/g, '\n').slice(0, maxLen);
}

export function pick(v, allowed, fb) {
  return allowed.includes(v) ? v : fb;
}

export function toList(v, { max = 500, map = (s) => s.trim() } = {}) {
  let arr;
  if (Array.isArray(v)) arr = v;
  else if (typeof v === 'string') arr = v.split(/[\n,;]+/);
  else arr = [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (item === null || item === undefined) continue;
    let s = String(item).trim();
    if (!s) continue;
    s = map(s);
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}
