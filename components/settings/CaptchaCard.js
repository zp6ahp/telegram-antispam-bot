'use client';

import { Card, Toggle, Field, NumberInput, Select } from '../ui';
import { useOptions } from './shared';
import { CAPTCHA_MODES, CAPTCHA_FAIL_ACTIONS } from '@/lib/settings';
import { useI18n } from '../i18n/I18nProvider';

export default function CaptchaCard(/** @type {any} */ { draft, setField }) {
  const { t } = useI18n();
  const modeOptions = useOptions(CAPTCHA_MODES, 'captchaMode');
  const failOptions = useOptions(CAPTCHA_FAIL_ACTIONS, 'captchaFail');
  return (
    <Card title={t('settings.captcha.title')} subtitle={t('settings.captcha.subtitle')}>
      <Toggle
        label={t('settings.captcha.enabled')}
        hint={t('settings.captcha.enabled.hint')}
        checked={draft.captcha.enabled}
        onChange={(/** @type {any} */ v) => setField('captcha.enabled', v)}
      />
      <div className="form-grid">
        <Field label={t('settings.captcha.mode.label')}>
          <Select
            value={draft.captcha.mode}
            onChange={(/** @type {any} */ v) => setField('captcha.mode', v)}
            options={modeOptions}
          />
        </Field>
        <Field label={t('settings.captcha.timeout.label')} hint={t('settings.captcha.timeout.hint')}>
          <NumberInput
            value={draft.captcha.timeoutSec}
            min={35}
            max={3600}
            suffix={t('unit.sec')}
            onChange={(/** @type {any} */ v) => setField('captcha.timeoutSec', v)}
          />
        </Field>
        <Field label={t('settings.captcha.failAction.label')}>
          <Select
            value={draft.captcha.failAction}
            onChange={(/** @type {any} */ v) => setField('captcha.failAction', v)}
            options={failOptions}
          />
        </Field>
      </div>
    </Card>
  );
}
