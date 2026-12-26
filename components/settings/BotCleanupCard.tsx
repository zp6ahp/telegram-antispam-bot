'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import { Card, Toggle, Field, NumberInput, Select } from '../ui';
import { useOptions } from './shared';
import { BOT_CLEANUP_SCOPES } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export default function BotCleanupCard({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  const scopeOptions = useOptions(BOT_CLEANUP_SCOPES, 'botCleanupScope');
  return (
    <Card title={t('settings.botCleanup.title')} subtitle={t('settings.botCleanup.subtitle')}>
      <Toggle
        label={t('settings.botCleanup.enabled')}
        hint={t('settings.botCleanup.enabled.hint')}
        checked={draft.botCleanup.enabled}
        onChange={(v) => setField('botCleanup.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.botCleanup.scope.label')} hint={t('settings.botCleanup.scope.hint')}>
          <Select
            value={draft.botCleanup.scope}
            onChange={(v) => setField('botCleanup.scope', v)}
            options={scopeOptions}
          />
        </Field>
        <Field label={t('settings.botCleanup.minutes.label')} hint={t('settings.botCleanup.minutes.hint')}>
          <NumberInput
            value={draft.botCleanup.minutes}
            min={1}
            max={10080}
            suffix={t('unit.min')}
            onChange={(v) => setField('botCleanup.minutes', v)}
          />
        </Field>
      </div>
    </Card>
  );
}
