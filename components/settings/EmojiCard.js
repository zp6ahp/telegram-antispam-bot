'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';

export default function EmojiCard({ draft, setField }) {
  return (
    <Card
      title="😀 Эмодзи"
      subtitle="Наказание за сообщения с большим количеством эмодзи подряд."
    >
      <Toggle
        label="Фильтр эмодзи включён"
        checked={draft.emoji.enabled}
        onChange={(v) => setField('emoji.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Максимум эмодзи в сообщении" hint="Если эмодзи больше — срабатывает фильтр">
          <NumberInput
            value={draft.emoji.maxCount}
            min={1}
            max={200}
            suffix="шт."
            onChange={(v) => setField('emoji.maxCount', v)}
          />
        </Field>
        <Field label="Действие при нарушении">
          <ActionSelect value={draft.emoji.action} onChange={(v) => setField('emoji.action', v)} />
        </Field>
      </div>
    </Card>
  );
}
