'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function CapsCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.caps.title')} subtitle={t('settings.caps.subtitle')}>
      <Toggle
        label={t('settings.caps.enabled')}
        checked={draft.caps.enabled}
        onChange={(/** @type {any} */ v) => setField('caps.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.caps.minLength.label')} hint={t('settings.caps.minLength.hint')}>
          <NumberInput
            value={draft.caps.minLength}
            min={4}
            max={200}
            suffix={t('unit.letters')}
            onChange={(/** @type {any} */ v) => setField('caps.minLength', v)}
          />
        </Field>
        <Field label={t('settings.caps.percent.label')} hint={t('settings.caps.percent.hint')}>
          <NumberInput
            value={draft.caps.percent}
            min={50}
            max={100}
            suffix="%"
            onChange={(/** @type {any} */ v) => setField('caps.percent', v)}
          />
        </Field>
        <Field label={t('settings.action.label')}>
          <ActionSelect value={draft.caps.action} onChange={(/** @type {any} */ v) => setField('caps.action', v)} />
        </Field>
      </div>
    </Card>
  );
}
