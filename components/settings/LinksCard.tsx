'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import { Card, Toggle, Field, NumberInput, TextArea } from '../ui';
import { ActionSelect, listText } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function LinksCard({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.links.title')} subtitle={t('settings.links.subtitle')}>
      <Toggle
        label={t('settings.links.enabled')}
        checked={draft.links.enabled}
        onChange={(v) => setField('links.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.action.label')}>
          <ActionSelect value={draft.links.action} onChange={(v) => setField('links.action', v)} />
        </Field>
        {draft.links.action === 'mute' && (
          <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
            <NumberInput
              value={draft.links.muteMinutes}
              min={1}
              max={525600}
              suffix={t('unit.min')}
              onChange={(v) => setField('links.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
      <Field label={t('settings.links.domains.label')} hint={t('settings.links.domains.hint')}>
        <TextArea
          mono
          rows={8}
          value={listText(draft.links.allowDomains)}
          onChange={(v) => setField('links.allowDomains', v)}
          placeholder={'youtube.com\ngithub.com'}
        />
      </Field>
      <div className="stack-sm">
        <Toggle
          label={t('settings.links.allowEmails.label')}
          hint={t('settings.links.allowEmails.hint')}
          checked={draft.links.allowEmails}
          onChange={(v) => setField('links.allowEmails', v)}
        />
        <Toggle
          label={t('settings.links.blockInvites.label')}
          hint={t('settings.links.blockInvites.hint')}
          checked={draft.links.blockInvites}
          onChange={(v) => setField('links.blockInvites', v)}
        />
        <Toggle
          label={t('settings.links.blockUsernames.label')}
          hint={t('settings.links.blockUsernames.hint')}
          checked={draft.links.blockUsernames}
          onChange={(v) => setField('links.blockUsernames', v)}
        />
      </div>
    </Card>
  );
}
