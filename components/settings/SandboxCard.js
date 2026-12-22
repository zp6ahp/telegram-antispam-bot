'use client';

import { Card, Toggle, Field, NumberInput } from '../ui';
import { ActionSelect } from './shared';

export default function SandboxCard({ draft, setField }) {
  return (
    <Card
      title="🧪 Песочница для новичков"
      subtitle="Новый участник (после капчи или входа) считается непроверенным, пока не отправит N сообщений, прошедших усиленные проверки. После этого становится доверенным и проверяется только обычными фильтрами."
    >
      <Toggle
        label="Песочница включена"
        hint="Затрагивает только новых участников, вступивших после включения; старые участники не ограничиваются"
        checked={draft.sandbox.enabled}
        onChange={(v) => setField('sandbox.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Сообщений для включения доверия" hint="Сколько нормальных сообщений переводит новичка в доверенные">
          <NumberInput
            value={draft.sandbox.messagesToTrust}
            min={1}
            max={50}
            suffix="шт."
            onChange={(v) => setField('sandbox.messagesToTrust', v)}
          />
        </Field>
        <Field label="Максимальная длина сообщения" hint="Символов текста или подписи к медиа">
          <NumberInput
            value={draft.sandbox.maxMessageLength}
            min={50}
            max={4000}
            suffix="симв."
            onChange={(v) => setField('sandbox.maxMessageLength', v)}
          />
        </Field>
        <Field label="Действие при нарушении">
          <ActionSelect
            value={draft.sandbox.action}
            onChange={(v) => setField('sandbox.action', v)}
          />
        </Field>
      </div>
      <div className="stack-sm">
        <Toggle
          label="Запретить ссылки на другие чаты и каналы"
          hint="t.me/…, telegram.me/…, telegram.dog/…, tg://… — каналы, чаты, инвайты. Работает отдельно: блокирует такие ссылки, даже если общий запрет ссылок ниже выключен"
          checked={draft.sandbox.blockTelegramLinks}
          onChange={(v) => setField('sandbox.blockTelegramLinks', v)}
        />
        <Toggle
          label="Запретить ссылки, @упоминания и премиум-эмодзи"
          hint="Проверяются entities/caption_entities (url, text_link, mention, custom_emoji) и текст/подпись на ссылки и @username"
          checked={draft.sandbox.blockLinksMentions}
          onChange={(v) => setField('sandbox.blockLinksMentions', v)}
        />
        <Toggle
          label="Запретить пересылки"
          hint="Любая пересылка (из канала или другого чата) от новичка удаляется"
          checked={draft.sandbox.blockForwards}
          onChange={(v) => setField('sandbox.blockForwards', v)}
        />
        <Toggle
          label="Запретить медиа-вложения"
          hint="Голосовые, видеокружки, контакты, геолокация, места, опросы"
          checked={draft.sandbox.blockMedia}
          onChange={(v) => setField('sandbox.blockMedia', v)}
        />
        <Toggle
          label="Проверять описание профиля (bio)"
          hint="На первом сообщении новичка бот пытается получить bio (getChat): ссылка/@username вместе со стоп-словом считается нарушением. Если Telegram не отдал bio — проверка пропускается"
          checked={draft.sandbox.checkBio}
          onChange={(v) => setField('sandbox.checkBio', v)}
        />
      </div>
    </Card>
  );
}
