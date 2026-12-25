'use client';

import { Card, Toggle, Field, TextInput, TextArea, Select } from '../ui';
import { listText } from '@/lib/format';
import { LOCALES } from '@/lib/i18n/client';
import { useI18n } from '../i18n/I18nProvider';

/** Основные переключатели и настройки логов/доверенных пользователей. */
export default function OverviewToggles(/** @type {any} */ { draft, setField }) {
  const { t, locale } = useI18n();
  const languageOptions = LOCALES.map((loc) => ({ value: loc, label: t(`locale.${loc}`) }));
  return (
    <div className="overview-grid">
      <div className="stack">
        <Card title={t('overview.toggles.title')}>
          <div className="stack-sm">
            <Toggle
              label={t('overview.enabled.label')}
              hint={t('overview.enabled.hint')}
              checked={draft.enabled}
              onChange={(/** @type {any} */ v) => setField('enabled', v)}
            />
            <Toggle
              label={t('overview.exemptAdmins.label')}
              hint={t('overview.exemptAdmins.hint')}
              checked={draft.exemptAdmins}
              onChange={(/** @type {any} */ v) => setField('exemptAdmins', v)}
            />
            <Toggle
              label={t('overview.deleteSpam.label')}
              hint={t('overview.deleteSpam.hint')}
              checked={draft.deleteSpam}
              onChange={(/** @type {any} */ v) => setField('deleteSpam', v)}
            />
            <Toggle
              label={t('overview.silentMode.label')}
              hint={t('overview.silentMode.hint')}
              checked={draft.silentMode}
              onChange={(/** @type {any} */ v) => setField('silentMode', v)}
            />
          </div>
        </Card>

        <Card title={t('overview.language.title')}>
          <Field label={t('overview.language.label')} hint={t('overview.language.hint')}>
            <Select
              value={draft.language || 'en'}
              onChange={(/** @type {any} */ v) => setField('language', v)}
              options={languageOptions}
            />
          </Field>
        </Card>

        <Card title={t('overview.logs.title')} subtitle={t('overview.logs.subtitle')}>
          <div className="stack-sm">
            <Field label={t('overview.logChannel.label')} hint={t('overview.logChannel.hint')}>
              <TextInput
                value={draft.logChannelId}
                onChange={(/** @type {any} */ v) => setField('logChannelId', v)}
                placeholder={t('overview.logChannel.placeholder')}
                mono
              />
            </Field>
            <Field label={t('overview.trusted.label')} hint={t('overview.trusted.hint')}>
              <TextArea
                value={listText(draft.trustedUsers)}
                onChange={(/** @type {any} */ v) => setField('trustedUsers', v)}
                rows={3}
                placeholder="123456789"
                mono
              />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
