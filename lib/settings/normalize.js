import { toList } from './primitives.js';

export function normalizeDomain(/** @type {any} */ value) {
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

export function normalizeIdList(/** @type {any} */ v) {
  return toList(v, {
    max: 300,
    map: (s) => String(s).replace(/[^\d-]/g, ''),
  }).filter((s) => /^-?\d+$/.test(s));
}

