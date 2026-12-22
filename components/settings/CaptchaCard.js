'use client';

import { Card, Toggle, Field, NumberInput, Select } from '../ui';
import { opts } from './shared';
import { CAPTCHA_MODES, CAPTCHA_MODES_RU, CAPTCHA_FAIL_ACTIONS, CAPTCHA_FAIL_ACTIONS_RU } from '@/lib/settings';

export default function CaptchaCard({ draft, setField }) {
  return (
    <Card
      title="🤖 Капча"
      subtitle="Новичок не сможет писать в чат, пока не подтвердит, что он человек. Если не пройдёт проверку — бот применит выбранное действие."
    >
      <Toggle
        label="Капча включена"
        hint="Требуются права администратора: ограничение участников и удаление сообщений"
        checked={draft.captcha.enabled}
        onChange={(v) => setField('captcha.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Тип проверки">
          <Select
            value={draft.captcha.mode}
            onChange={(v) => setField('captcha.mode', v)}
            options={opts(CAPTCHA_MODES, CAPTCHA_MODES_RU)}
          />
        </Field>
        <Field label="Время на прохождение" hint="От 35 секунд до 1 часа">
          <NumberInput
            value={draft.captcha.timeoutSec}
            min={35}
            max={3600}
            suffix="сек"
            onChange={(v) => setField('captcha.timeoutSec', v)}
          />
        </Field>
        <Field label="Если капча не пройдена">
          <Select
            value={draft.captcha.failAction}
            onChange={(v) => setField('captcha.failAction', v)}
            options={opts(CAPTCHA_FAIL_ACTIONS, CAPTCHA_FAIL_ACTIONS_RU)}
          />
        </Field>
      </div>
    </Card>
  );
}
