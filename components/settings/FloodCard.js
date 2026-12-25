'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function FloodCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.flood.title')} subtitle={t('settings.flood.subtitle')}>
      <Toggle
        label={t('settings.flood.enabled')}
        checked={draft.flood.enabled}
        onChange={(/** @type {any} */ v) => setField('flood.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.flood.count.label')} hint={t('settings.flood.count.hint')}>
          <NumberInput
            value={draft.flood.count}
            min={2}
            max={100}
            suffix={t('unit.pieces')}
            onChange={(/** @type {any} */ v) => setField('flood.count', v)}
          />
        </Field>
        <Field label={t('settings.flood.window.label')} hint={t('settings.flood.window.hint')}>
          <NumberInput
            value={draft.flood.windowSec}
            min={1}
            max={300}
            suffix={t('unit.sec')}
            onChange={(/** @type {any} */ v) => setField('flood.windowSec', v)}
          />
        </Field>
        <Field label={t('settings.action.label')}>
          <ActionSelect value={draft.flood.action} onChange={(/** @type {any} */ v) => setField('flood.action', v)} />
        </Field>
        {draft.flood.action === 'mute' && (
          <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
            <NumberInput
              value={draft.flood.muteMinutes}
              min={1}
              max={525600}
              suffix={t('unit.min')}
              onChange={(/** @type {any} */ v) => setField('flood.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
    </Card>
  );
}
