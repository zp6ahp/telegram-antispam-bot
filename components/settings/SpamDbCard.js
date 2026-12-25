'use client';

import { Card, Toggle, Field, NumberInput, Select } from '../ui';
import { useOptions } from './shared';
import { SPAMDB_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export default function SpamDbCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  const actionOptions = useOptions(SPAMDB_ACTIONS, 'spamDbAction');
  return (
    <Card title={t('settings.spamDb.title')} subtitle={t('settings.spamDb.subtitle')}>
      <Toggle
        label={t('settings.spamDb.enabled')}
        checked={draft.spamDb.enabled}
        onChange={(/** @type {any} */ v) => setField('spamDb.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.spamDb.action.label')} hint={t('settings.spamDb.action.hint')}>
          <Select
            value={draft.spamDb.action}
            onChange={(/** @type {any} */ v) => setField('spamDb.action', v)}
            options={actionOptions}
          />
        </Field>
        <Field label={t('settings.spamDb.cache.label')} hint={t('settings.spamDb.cache.hint')}>
          <NumberInput
            value={draft.spamDb.cacheMinutes}
            min={1}
            max={60}
            suffix={t('unit.min')}
            onChange={(/** @type {any} */ v) => setField('spamDb.cacheMinutes', v)}
          />
        </Field>
      </div>
      <div className="stack-sm">
        <Toggle
          label={t('settings.spamDb.lols.label')}
          hint={t('settings.spamDb.lols.hint')}
          checked={draft.spamDb.lols}
          onChange={(/** @type {any} */ v) => setField('spamDb.lols', v)}
        />
        <Toggle
          label={t('settings.spamDb.cas.label')}
          hint={t('settings.spamDb.cas.hint')}
          checked={draft.spamDb.cas}
          onChange={(/** @type {any} */ v) => setField('spamDb.cas', v)}
        />
        <Toggle
          label={t('settings.spamDb.onJoin.label')}
          hint={t('settings.spamDb.onJoin.hint')}
          checked={draft.spamDb.onJoin}
          onChange={(/** @type {any} */ v) => setField('spamDb.onJoin', v)}
        />
        <Toggle
          label={t('settings.spamDb.inSandbox.label')}
          hint={t('settings.spamDb.inSandbox.hint')}
          checked={draft.spamDb.inSandbox}
          onChange={(/** @type {any} */ v) => setField('spamDb.inSandbox', v)}
        />
      </div>
    </Card>
  );
}
