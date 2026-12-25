import { toList } from './primitives.ts';

export function normalizeDomain(value: unknown): string {
  let d = String(value || '')
    .trim()
    .toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '');
  d = d.replace(/^\*\./, '');
  d = d.replace(/^www\./, '');
  d = d.split(/[/?#]/)[0];
  d = d.replace(/:\d+$/, '');
  if (!d || !/^[a-z0-9.-]+$/.test(d) || !d.includes('.')) return '';
  return d;
}

export function normalizeIdList(value: unknown): string[] {
  return toList(value, {
    max: 300,
    map: (s) => String(s).replace(/[^\d-]/g, ''),
  }).filter((s) => /^-?\d+$/.test(s));
}
