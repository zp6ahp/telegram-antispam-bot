'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function SandboxCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.sandbox.title')} subtitle={t('settings.sandbox.subtitle')}>
      <Toggle
        label={t('settings.sandbox.enabled')}
        hint={t('settings.sandbox.enabled.hint')}
        checked={draft.sandbox.enabled}
        onChange={(/** @type {any} */ v) => setField('sandbox.enabled', v)}
      />
      <div className="form-grid">
        <Field
          label={t('settings.sandbox.messagesToTrust.label')}
          hint={t('settings.sandbox.messagesToTrust.hint')}
        >
          <NumberInput
            value={draft.sandbox.messagesToTrust}
            min={1}
            max={50}
            suffix={t('unit.pieces')}
            onChange={(/** @type {any} */ v) => setField('sandbox.messagesToTrust', v)}
          />
        </Field>
        <Field label={t('settings.sandbox.maxLen.label')} hint={t('settings.sandbox.maxLen.hint')}>
          <NumberInput
            value={draft.sandbox.maxMessageLength}
            min={50}
            max={4000}
            suffix={t('unit.chars')}
            onChange={(/** @type {any} */ v) => setField('sandbox.maxMessageLength', v)}
          />
        </Field>
        <Field label={t('settings.action.label')}>
          <ActionSelect
            value={draft.sandbox.action}
            onChange={(/** @type {any} */ v) => setField('sandbox.action', v)}
          />
        </Field>
      </div>
      <div className="stack-sm">
        <Toggle
          label={t('settings.sandbox.blockTelegramLinks.label')}
          hint={t('settings.sandbox.blockTelegramLinks.hint')}
          checked={draft.sandbox.blockTelegramLinks}
          onChange={(/** @type {any} */ v) => setField('sandbox.blockTelegramLinks', v)}
        />
        <Toggle
          label={t('settings.sandbox.blockLinksMentions.label')}
          hint={t('settings.sandbox.blockLinksMentions.hint')}
          checked={draft.sandbox.blockLinksMentions}
          onChange={(/** @type {any} */ v) => setField('sandbox.blockLinksMentions', v)}
        />
        <Toggle
          label={t('settings.sandbox.blockForwards.label')}
          hint={t('settings.sandbox.blockForwards.hint')}
          checked={draft.sandbox.blockForwards}
          onChange={(/** @type {any} */ v) => setField('sandbox.blockForwards', v)}
        />
        <Toggle
          label={t('settings.sandbox.blockMedia.label')}
          hint={t('settings.sandbox.blockMedia.hint')}
          checked={draft.sandbox.blockMedia}
          onChange={(/** @type {any} */ v) => setField('sandbox.blockMedia', v)}
        />
        <Toggle
          label={t('settings.sandbox.checkBio.label')}
          hint={t('settings.sandbox.checkBio.hint')}
          checked={draft.sandbox.checkBio}
          onChange={(/** @type {any} */ v) => setField('sandbox.checkBio', v)}
        />
      </div>
    </Card>
  );
}
