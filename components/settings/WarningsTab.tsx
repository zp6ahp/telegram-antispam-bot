'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import { Card, Field, NumberInput, Select } from '../ui';
import { useOptions } from './shared';
import { WARN_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export default function WarningsTab({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  const actionOptions = useOptions(WARN_ACTIONS, 'warnAction');
  return (
    <div className="stack">
      <Card title={t('settings.warnings.title')} subtitle={t('settings.warnings.subtitle')}>
        <div className="form-grid">
          <Field label={t('settings.warnings.max.label')} hint={t('settings.warnings.max.hint')}>
            <NumberInput
              value={draft.warnings.max}
              min={1}
              max={20}
              suffix={t('unit.pieces')}
              onChange={(v) => setField('warnings.max', v)}
            />
          </Field>
          <Field label={t('settings.warnings.action.label')}>
            <Select
              value={draft.warnings.action}
              onChange={(v) => setField('warnings.action', v)}
              options={actionOptions}
            />
          </Field>
          {draft.warnings.action === 'mute' && (
            <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
              <NumberInput
                value={draft.warnings.muteMinutes}
                min={1}
                max={525600}
                suffix={t('unit.min')}
                onChange={(v) => setField('warnings.muteMinutes', v)}
              />
            </Field>
          )}
          <Field label={t('settings.warnings.expire.label')} hint={t('settings.warnings.expire.hint')}>
            <NumberInput
              value={draft.warnings.expireDays}
              min={1}
              max={365}
              suffix={t('unit.daysShort')}
              onChange={(v) => setField('warnings.expireDays', v)}
            />
          </Field>
        </div>
      </Card>
    </div>
  );
}
