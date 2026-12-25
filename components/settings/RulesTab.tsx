'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import { Card, Toggle, Field, TextArea } from '../ui';
import { useI18n } from '../i18n/I18nProvider';

export default function RulesTab({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  return (
    <div className="stack">
      <Card title={t('settings.rules.title')} subtitle={t('settings.rules.subtitle')}>
        <Field label={t('settings.rules.text.label')}>
          <TextArea
            rows={8}
            value={draft.rules.text}
            onChange={(v) => setField('rules.text', v)}
            placeholder={t('settings.rules.text.placeholder')}
          />
        </Field>
      </Card>

      <Card title={t('settings.welcome.title')} subtitle={t('settings.welcome.subtitle')}>
        <Toggle
          label={t('settings.welcome.enabled')}
          checked={draft.welcome.enabled}
          onChange={(v) => setField('welcome.enabled', v)}
        />
        <Field label={t('settings.welcome.text.label')} hint={t('settings.welcome.text.hint')}>
          <TextArea
            rows={5}
            value={draft.welcome.text}
            onChange={(v) => setField('welcome.text', v)}
            placeholder={t('settings.welcome.text.placeholder')}
          />
        </Field>
      </Card>
    </div>
  );
}
