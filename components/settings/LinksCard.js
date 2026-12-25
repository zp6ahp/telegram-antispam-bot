'use client';

import { Card, Toggle, Field, NumberInput, TextArea } from '../ui';
import { ActionSelect, listText } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function LinksCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.links.title')} subtitle={t('settings.links.subtitle')}>
      <Toggle
        label={t('settings.links.enabled')}
        checked={draft.links.enabled}
        onChange={(/** @type {any} */ v) => setField('links.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.action.label')}>
          <ActionSelect value={draft.links.action} onChange={(/** @type {any} */ v) => setField('links.action', v)} />
        </Field>
        {draft.links.action === 'mute' && (
          <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
            <NumberInput
              value={draft.links.muteMinutes}
              min={1}
              max={525600}
              suffix={t('unit.min')}
              onChange={(/** @type {any} */ v) => setField('links.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
      <Field label={t('settings.links.domains.label')} hint={t('settings.links.domains.hint')}>
        <TextArea
          mono
          rows={8}
          value={listText(draft.links.allowDomains)}
          onChange={(/** @type {any} */ v) => setField('links.allowDomains', v)}
          placeholder={'youtube.com\ngithub.com'}
        />
      </Field>
      <div className="stack-sm">
        <Toggle
          label={t('settings.links.allowEmails.label')}
          hint={t('settings.links.allowEmails.hint')}
          checked={draft.links.allowEmails}
          onChange={(/** @type {any} */ v) => setField('links.allowEmails', v)}
        />
        <Toggle
          label={t('settings.links.blockInvites.label')}
          hint={t('settings.links.blockInvites.hint')}
          checked={draft.links.blockInvites}
          onChange={(/** @type {any} */ v) => setField('links.blockInvites', v)}
        />
        <Toggle
          label={t('settings.links.blockUsernames.label')}
          hint={t('settings.links.blockUsernames.hint')}
          checked={draft.links.blockUsernames}
          onChange={(/** @type {any} */ v) => setField('links.blockUsernames', v)}
        />
      </div>
    </Card>
  );
}
