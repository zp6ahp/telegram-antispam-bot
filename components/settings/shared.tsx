'use client';

import { Select } from '../ui';
import { FILTER_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export const opts = (values: readonly string[], labels: Record<string, string>): { value: string; label: string }[] =>
  values.map((v) => ({ value: v, label: labels[v] }));
export { listText } from '@/lib/format';

export interface ActionSelectProps {
  value: string;
  onChange: (value: string) => void;
}

/** Строит options для Select по префиксу ключей перевода. */
export function useOptions(values: readonly string[], prefix: string): { value: string; label: string }[] {
  const { t } = useI18n();
  return values.map((v) => ({ value: v, label: t(`${prefix}.${v}`) }));
}

export function ActionSelect({ value, onChange }: ActionSelectProps) {
  const options = useOptions(FILTER_ACTIONS, 'filterAction');
  return <Select value={value} onChange={onChange} options={options} />;
}
