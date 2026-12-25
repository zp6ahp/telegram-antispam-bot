'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function DuplicatesCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.duplicates.title')} subtitle={t('settings.duplicates.subtitle')}>
      <Toggle
        label={t('settings.duplicates.enabled')}
        checked={draft.duplicates.enabled}
        onChange={(/** @type {any} */ v) => setField('duplicates.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.duplicates.count.label')} hint={t('settings.duplicates.count.hint')}>
          <NumberInput
            value={draft.duplicates.count}
            min={2}
            max={50}
            suffix={t('unit.times')}
            onChange={(/** @type {any} */ v) => setField('duplicates.count', v)}
          />
        </Field>
        <Field label={t('settings.duplicates.window.label')}>
          <NumberInput
            value={draft.duplicates.windowSec}
            min={5}
            max={3600}
            suffix={t('unit.sec')}
            onChange={(/** @type {any} */ v) => setField('duplicates.windowSec', v)}
          />
        </Field>
        <Field label={t('settings.action.label')}>
          <ActionSelect
            value={draft.duplicates.action}
            onChange={(/** @type {any} */ v) => setField('duplicates.action', v)}
          />
        </Field>
        {draft.duplicates.action === 'mute' && (
          <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
            <NumberInput
              value={draft.duplicates.muteMinutes}
              min={1}
              max={525600}
              suffix={t('unit.min')}
              onChange={(/** @type {any} */ v) => setField('duplicates.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
    </Card>
  );
}
