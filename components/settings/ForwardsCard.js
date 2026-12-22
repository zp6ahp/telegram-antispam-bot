'use client';

import { Card, Toggle, Field } from '../ui';
import { ActionSelect } from './shared';

export default function ForwardsCard({ draft, setField }) {
  return (
    <Card
      title="📡 Пересылки из каналов"
      subtitle="Удаляет сообщения, пересланные из Telegram-каналов (реклама и спам-рассылки)."
    >
      <Toggle
        label="Блокировать пересылки из каналов"
        hint="Обычные пересылки от пользователей не затрагиваются"
        checked={draft.forwards.enabled}
        onChange={(v) => setField('forwards.enabled', v)}
      />
      <Toggle
        label="Блокировать сообщения от имени каналов"
        hint="Если участник пишет от имени своего канала (sender_chat не равен чату) — сообщение удаляется, канал блокируется в чате через banChatSenderChat. Анонимные админы и автопости из привязанного канала не затрагиваются"
        checked={draft.forwards.blockChannelSenders}
        onChange={(v) => setField('forwards.blockChannelSenders', v)}
      />
      <div className="form-grid">
        <Field label="Действие при нарушении">
          <ActionSelect
            value={draft.forwards.action}
            onChange={(v) => setField('forwards.action', v)}
          />
        </Field>
      </div>
    </Card>
  );
}
