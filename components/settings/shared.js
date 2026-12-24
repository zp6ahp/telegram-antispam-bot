'use client';

import { Select } from '../ui';
import { FILTER_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export const opts = (values, labels) => values.map((v) => ({ value: v, label: labels[v] }));
export { listText } from '@/lib/format';

/** Строит options для Select по префиксу ключей перевода. */
export function useOptions(values, prefix) {
  const { t } = useI18n();
  return values.map((v) => ({ value: v, label: t(`${prefix}.${v}`) }));
}

export function ActionSelect({ value, onChange }) {
  const options = useOptions(FILTER_ACTIONS, 'filterAction');
  return <Select value={value} onChange={onChange} options={options} />;
}
