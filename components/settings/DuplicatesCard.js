'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';

export default function DuplicatesCard({ draft, setField }) {
  return (
    <Card
      title="🔁 Дубли"
      subtitle="Наказание за многократный повтор одного и того же текста."
    >
      <Toggle
        label="Фильтр дублей включён"
        checked={draft.duplicates.enabled}
        onChange={(v) => setField('duplicates.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Сколько повторов" hint="Одинаковых сообщений за окно">
          <NumberInput
            value={draft.duplicates.count}
            min={2}
            max={50}
            suffix="раз"
            onChange={(v) => setField('duplicates.count', v)}
          />
        </Field>
        <Field label="Окно времени">
          <NumberInput
            value={draft.duplicates.windowSec}
            min={5}
            max={3600}
            suffix="сек"
            onChange={(v) => setField('duplicates.windowSec', v)}
          />
        </Field>
        <Field label="Действие при нарушении">
          <ActionSelect
            value={draft.duplicates.action}
            onChange={(v) => setField('duplicates.action', v)}
          />
        </Field>
        {draft.duplicates.action === 'mute' && (
          <Field label="Длительность мута" hint="В минутах">
            <NumberInput
              value={draft.duplicates.muteMinutes}
              min={1}
              max={525600}
              suffix="мин"
              onChange={(v) => setField('duplicates.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
    </Card>
  );
}
