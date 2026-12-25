'use client';

import { Card, Toggle, Field } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function ForwardsCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.forwards.title')} subtitle={t('settings.forwards.subtitle')}>
      <Toggle
        label={t('settings.forwards.enabled')}
        hint={t('settings.forwards.enabled.hint')}
        checked={draft.forwards.enabled}
        onChange={(/** @type {any} */ v) => setField('forwards.enabled', v)}
      />
      <Toggle
        label={t('settings.forwards.channelSenders.label')}
        hint={t('settings.forwards.channelSenders.hint')}
        checked={draft.forwards.blockChannelSenders}
        onChange={(/** @type {any} */ v) => setField('forwards.blockChannelSenders', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.action.label')}>
          <ActionSelect
            value={draft.forwards.action}
            onChange={(/** @type {any} */ v) => setField('forwards.action', v)}
          />
        </Field>
      </div>
    </Card>
  );
}
