'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function EmojiCard({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.emoji.title')} subtitle={t('settings.emoji.subtitle')}>
      <Toggle
        label={t('settings.emoji.enabled')}
        checked={draft.emoji.enabled}
        onChange={(v) => setField('emoji.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.emoji.max.label')} hint={t('settings.emoji.max.hint')}>
          <NumberInput
            value={draft.emoji.maxCount}
            min={1}
            max={200}
            suffix={t('unit.pieces')}
            onChange={(v) => setField('emoji.maxCount', v)}
          />
        </Field>
        <Field label={t('settings.action.label')}>
          <ActionSelect value={draft.emoji.action} onChange={(v) => setField('emoji.action', v)} />
        </Field>
      </div>
    </Card>
  );
}
