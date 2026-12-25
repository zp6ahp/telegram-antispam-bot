'use client';
import type { AsbSystemView } from '@/types/ui.ts';

import { Card } from '../ui';
import { formatDateTime } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export interface SecurityCardProps {
  system: AsbSystemView;
}

export default function SecurityCard({ system }: SecurityCardProps) {
  const { t, locale } = useI18n();
  return (
    <Card title={t('system.security.title')}>
      <ul className="security-list">
        <li>{t('system.security.item1')}</li>
        <li>{t('system.security.item2')}</li>
        <li>{t('system.security.item3')}</li>
        <li>{t('system.security.item4')}</li>
      </ul>
      <div className="field-hint">
        {t('system.security.updated')}{' '}
        {system.updatedAt
          ? `${formatDateTime(system.updatedAt, locale)} (${system.updatedBy || '—'})`
          : '—'}
      </div>
    </Card>
  );
}
