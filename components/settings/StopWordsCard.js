'use client';

import { Card, Toggle, Field, NumberInput, TextArea } from '../ui';
import { ActionSelect, listText } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export default function StopWordsCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  return (
    <Card title={t('settings.stopWords.title')} subtitle={t('settings.stopWords.subtitle')}>
      <Toggle
        label={t('settings.stopWords.enabled')}
        checked={draft.stopWords.enabled}
        onChange={(/** @type {any} */ v) => setField('stopWords.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.action.label')}>
          <ActionSelect
            value={draft.stopWords.action}
            onChange={(/** @type {any} */ v) => setField('stopWords.action', v)}
          />
        </Field>
        {draft.stopWords.action === 'mute' && (
          <Field label={t('settings.muteDuration.label')} hint={t('settings.muteDuration.hint')}>
            <NumberInput
              value={draft.stopWords.muteMinutes}
              min={1}
              max={525600}
              suffix={t('unit.min')}
              onChange={(/** @type {any} */ v) => setField('stopWords.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
      <div className="stack-sm">
        <Toggle
          label={t('settings.stopWords.matchSubstring.label')}
          hint={t('settings.stopWords.matchSubstring.hint')}
          checked={draft.stopWords.matchSubstring}
          onChange={(/** @type {any} */ v) => setField('stopWords.matchSubstring', v)}
        />
        <Toggle
          label={t('settings.stopWords.useRegex.label')}
          hint={t('settings.stopWords.useRegex.hint')}
          checked={draft.stopWords.useRegex}
          onChange={(/** @type {any} */ v) => setField('stopWords.useRegex', v)}
        />
      </div>
      <Field
        label={
          draft.stopWords.useRegex
            ? t('settings.stopWords.regex.label')
            : t('settings.stopWords.words.label')
        }
        hint={t('settings.stopWords.list.hint')}
      >
        <TextArea
          mono
          rows={10}
          value={listText(draft.stopWords.words)}
          onChange={(/** @type {any} */ v) => setField('stopWords.words', v)}
          placeholder={t('settings.stopWords.placeholder')}
        />
      </Field>
    </Card>
  );
}
