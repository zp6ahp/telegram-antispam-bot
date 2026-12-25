'use client';

import { Field, TextInput, NumberInput, Toggle } from '../ui';
import ScheduleFields, { ScheduleDaysField } from './ScheduleFields';
import FormattedTextEditor from './FormattedTextEditor';
import { useI18n } from '../i18n/I18nProvider';

export default function AdEditor(/** @type {any} */ { draft, setDraftField, saving, onSave, onCancel, onError }) {
  const { t } = useI18n();
  return (
    <div className="ad-editor">
      <div className="ad-editor-head">
        <h3>{draft.id ? t('ads.editor.edit') : t('ads.editor.new')}</h3>
      </div>
      <div className="form-grid">
        <Field label={t('ads.name.label')}>
          <TextInput
            value={draft.name}
            onChange={(/** @type {any} */ v) => setDraftField('name', v)}
            placeholder={t('ads.name.placeholder')}
          />
        </Field>
        <ScheduleFields draft={draft} setDraftField={setDraftField} />
      </div>

      <ScheduleDaysField draft={draft} setDraftField={setDraftField} />

      <FormattedTextEditor value={draft.text} onChange={(/** @type {any} */ v) => setDraftField('text', v)} onError={onError} />

      <div className="form-grid">
        <Field label={t('ads.photo.label')} hint={t('ads.photo.hint')}>
          <TextInput
            value={draft.photoUrl}
            onChange={(/** @type {any} */ v) => setDraftField('photoUrl', v)}
            placeholder="https://example.com/banner.jpg"
            mono
          />
        </Field>
        <Field label={t('ads.deleteAfter.label')} hint={t('ads.deleteAfter.hint')}>
          <NumberInput
            value={draft.deleteAfterMinutes}
            min={0}
            max={10080}
            suffix={t('unit.min')}
            onChange={(/** @type {any} */ v) => setDraftField('deleteAfterMinutes', v)}
          />
        </Field>
        <Field label={t('ads.buttonText.label')} hint={t('ads.buttonText.hint')}>
          <TextInput
            value={draft.buttonText}
            onChange={(/** @type {any} */ v) => setDraftField('buttonText', v)}
            placeholder={t('ads.buttonText.placeholder')}
          />
        </Field>
        <Field label={t('ads.buttonUrl.label')}>
          <TextInput
            value={draft.buttonUrl}
            onChange={(/** @type {any} */ v) => setDraftField('buttonUrl', v)}
            placeholder="https://example.com"
            mono
          />
        </Field>
      </div>

      <div className="stack-sm">
        <Toggle
          label={t('ads.pin.label')}
          hint={t('ads.pin.hint')}
          checked={draft.pin}
          onChange={(/** @type {any} */ v) => setDraftField('pin', v)}
        />
        <Toggle
          label={t('ads.silent.label')}
          hint={t('ads.silent.hint')}
          checked={draft.disableNotification}
          onChange={(/** @type {any} */ v) => setDraftField('disableNotification', v)}
        />
        <Toggle
          label={t('ads.scheduleActive.label')}
          hint={t('ads.scheduleActive.hint')}
          checked={draft.enabled}
          onChange={(/** @type {any} */ v) => setDraftField('enabled', v)}
        />
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={onSave} disabled={saving}>
          {saving ? t('common.saving') : draft.id ? t('ads.savePost') : t('ads.createPost')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
