'use client';

import { Card, Field, NumberInput, Select } from '../ui';
import { opts } from './shared';
import { WARN_ACTIONS, WARN_ACTIONS_RU } from '@/lib/settings';

export default function WarningsTab({ draft, setField }) {
  return (
    <div className="stack">
      <Card
        title="⚠️ Система предупреждений"
        subtitle="Когда пользователь набирает максимум предупреждений, бот автоматически применяет наказание и сбрасывает счётчик."
      >
        <div className="form-grid">
          <Field label="Максимум предупреждений" hint="После этого числа — наказание">
            <NumberInput
              value={draft.warnings.max}
              min={1}
              max={20}
              suffix="шт."
              onChange={(v) => setField('warnings.max', v)}
            />
          </Field>
          <Field label="Наказание при лимите">
            <Select
              value={draft.warnings.action}
              onChange={(v) => setField('warnings.action', v)}
              options={opts(WARN_ACTIONS, WARN_ACTIONS_RU)}
            />
          </Field>
          {draft.warnings.action === 'mute' && (
            <Field label="Длительность мута" hint="В минутах">
              <NumberInput
                value={draft.warnings.muteMinutes}
                min={1}
                max={525600}
                suffix="мин"
                onChange={(v) => setField('warnings.muteMinutes', v)}
              />
            </Field>
          )}
          <Field label="Срок действия предупреждений" hint="Через сколько дней предупреждение сгорает">
            <NumberInput
              value={draft.warnings.expireDays}
              min={1}
              max={365}
              suffix="дн."
              onChange={(v) => setField('warnings.expireDays', v)}
            />
          </Field>
        </div>
      </Card>
    </div>
  );
}
