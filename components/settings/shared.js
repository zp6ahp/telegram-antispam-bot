'use client';

import { Select } from '../ui';
import { FILTER_ACTIONS, FILTER_ACTIONS_RU } from '@/lib/settings';

export const opts = (values, labels) => values.map((v) => ({ value: v, label: labels[v] }));
export { listText } from '@/lib/format';

export function ActionSelect({ value, onChange }) {
  return (
    <Select value={value} onChange={onChange} options={opts(FILTER_ACTIONS, FILTER_ACTIONS_RU)} />
  );
}
