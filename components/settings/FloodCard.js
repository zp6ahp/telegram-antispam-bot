'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';

export default function FloodCard({ draft, setField }) {
  return (
    <Card
      title="🌊 Флуд"
      subtitle="Срабатывает, когда пользователь отправляет слишком много сообщений за короткое время."
    >
      <Toggle
        label="Фильтр флуда включён"
        checked={draft.flood.enabled}
        onChange={(v) => setField('flood.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Количество сообщений" hint="Сколько сообщений за окно считаются флудом">
          <NumberInput
            value={draft.flood.count}
            min={2}
            max={100}
            suffix="шт."
            onChange={(v) => setField('flood.count', v)}
          />
        </Field>
        <Field label="Окно времени" hint="Промежуток, в котором считаются сообщения">
          <NumberInput
            value={draft.flood.windowSec}
            min={1}
            max={300}
            suffix="сек"
            onChange={(v) => setField('flood.windowSec', v)}
          />
        </Field>
        <Field label="Действие при нарушении">
          <ActionSelect value={draft.flood.action} onChange={(v) => setField('flood.action', v)} />
        </Field>
        {draft.flood.action === 'mute' && (
          <Field label="Длительность мута" hint="В минутах">
            <NumberInput
              value={draft.flood.muteMinutes}
              min={1}
              max={525600}
              suffix="мин"
              onChange={(v) => setField('flood.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
    </Card>
  );
}
