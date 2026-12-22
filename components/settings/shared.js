'use client';

import { Select } from '../ui';
import { FILTER_ACTIONS, FILTER_ACTIONS_RU } from '@/lib/settings';

export const opts = (values, labels) => values.map((v) => ({ value: v, label: labels[v] }));
export const listText = (v) => (Array.isArray(v) ? v.join('\n') : String(v ?? ''));

export function ActionSelect({ value, onChange }) {
  return (
    <Select value={value} onChange={onChange} options={opts(FILTER_ACTIONS, FILTER_ACTIONS_RU)} />
  );
}
