'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';

export default function CapsCard({ draft, setField }) {
  return (
    <Card
      title="🔠 КАПС"
      subtitle="Реагирует на сообщения, где почти все буквы заглавные."
    >
      <Toggle
        label="Фильтр КАПСА включён"
        checked={draft.caps.enabled}
        onChange={(v) => setField('caps.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Минимум букв в сообщении" hint="Короткие сообщения не проверяются">
          <NumberInput
            value={draft.caps.minLength}
            min={4}
            max={200}
            suffix="букв"
            onChange={(v) => setField('caps.minLength', v)}
          />
        </Field>
        <Field label="Порог заглавных букв" hint="Процент заглавных от всех букв">
          <NumberInput
            value={draft.caps.percent}
            min={50}
            max={100}
            suffix="%"
            onChange={(v) => setField('caps.percent', v)}
          />
        </Field>
        <Field label="Действие при нарушении">
          <ActionSelect value={draft.caps.action} onChange={(v) => setField('caps.action', v)} />
        </Field>
      </div>
    </Card>
  );
}
