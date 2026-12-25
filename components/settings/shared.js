'use client';

import { Select } from '../ui';
import { FILTER_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export const opts = (/** @type {any} */ values, /** @type {any} */ labels) => values.map((/** @type {any} */ v) => ({ value: v, label: labels[v] }));
export { listText } from '@/lib/format';

/** Строит options для Select по префиксу ключей перевода. */
export function useOptions(/** @type {any} */ values, /** @type {any} */ prefix) {
  const { t } = useI18n();
  return values.map((/** @type {any} */ v) => ({ value: v, label: t(`${prefix}.${v}`) }));
}

export function ActionSelect(/** @type {any} */ { value, onChange }) {
  const options = useOptions(FILTER_ACTIONS, 'filterAction');
  return <Select value={value} onChange={onChange} options={options} />;
}
