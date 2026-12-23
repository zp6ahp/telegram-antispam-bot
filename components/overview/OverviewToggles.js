'use client';

import { Card, Toggle, Field, TextInput, TextArea } from '../ui';
import { listText } from '@/lib/format';

/** Основные переключатели и настройки логов/доверенных пользователей. */
export default function OverviewToggles({ draft, setField }) {
  return (
    <div className="overview-grid">
      <div className="stack">
        <Card title="Основные переключатели">
          <div className="stack-sm">
            <Toggle
              label="Модерация включена"
              hint="Главный выключатель всех фильтров и капчи"
              checked={draft.enabled}
              onChange={(v) => setField('enabled', v)}
            />
            <Toggle
              label="Не трогать администраторов"
              hint="Администраторы чата не проверяются. Глобальные админы бота и доверенные пользователи не модерируются всегда"
              checked={draft.exemptAdmins}
              onChange={(v) => setField('exemptAdmins', v)}
            />
            <Toggle
              label="Удалять сообщения с нарушениями"
              hint="Если выключить — бот будет только выдавать предупреждения"
              checked={draft.deleteSpam}
              onChange={(v) => setField('deleteSpam', v)}
            />
            <Toggle
              label="Тихий режим"
              hint="Не отправлять в чат уведомления о предупреждениях и наказаниях"
              checked={draft.silentMode}
              onChange={(v) => setField('silentMode', v)}
            />
          </div>
        </Card>

        <Card
          title="Логи и доверенные пользователи"
          subtitle="Куда присылать отчёты о модерации и жалобах"
        >
          <div className="stack-sm">
            <Field
              label="ID канала для логов"
              hint="Например -1001234567890 или @channel_username. Бот должен быть админом канала. Туда приходят все наказания и команды /report."
            >
              <TextInput
                value={draft.logChannelId}
                onChange={(v) => setField('logChannelId', v)}
                placeholder="-1001234567890 или @my_log_channel"
                mono
              />
            </Field>
            <Field
              label="Доверенные пользователи"
              hint="ID через запятую или с новой строки — этих пользователей бот никогда не модерирует."
            >
              <TextArea
                value={listText(draft.trustedUsers)}
                onChange={(v) => setField('trustedUsers', v)}
                rows={3}
                placeholder="123456789"
                mono
              />
            </Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
