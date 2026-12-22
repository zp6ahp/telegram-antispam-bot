'use client';

import { Card, Toggle, Field, NumberInput, Select } from '../ui';
import { opts } from './shared';
import { SPAMDB_ACTIONS, SPAMDB_ACTIONS_RU } from '@/lib/settings';

export default function SpamDbCard({ draft, setField }) {
  return (
    <Card
      title="🗃️ Внешние базы спамеров (CAS и LOLS)"
      subtitle="Проверка user_id по мировым базам при входе в чат и в песочнице новичка. Запросы идут параллельно с таймаутом ~1.8 с, ошибки не ломают бота (fail-open), результат кэшируется в Redis."
    >
      <Toggle
        label="Проверять по внешним базам"
        checked={draft.spamDb.enabled}
        onChange={(v) => setField('spamDb.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Действие при обнаружении" hint="Рекомендуется бан — это глобальные бан-листы">
          <Select
            value={draft.spamDb.action}
            onChange={(v) => setField('spamDb.action', v)}
            options={opts(SPAMDB_ACTIONS, SPAMDB_ACTIONS_RU)}
          />
        </Field>
        <Field label="Кэш результата" hint="Сколько минут помнить ответ баз по пользователю">
          <NumberInput
            value={draft.spamDb.cacheMinutes}
            min={1}
            max={60}
            suffix="мин"
            onChange={(v) => setField('spamDb.cacheMinutes', v)}
          />
        </Field>
      </div>
      <div className="stack-sm">
        <Toggle
          label="LOLS (@LolsBot)"
          hint="Русскоязычная база: api.lols.bot/account — бесплатно, без ключа"
          checked={draft.spamDb.lols}
          onChange={(v) => setField('spamDb.lols', v)}
        />
        <Toggle
          label="CAS (Combot Anti-Spam)"
          hint="Мировая база. Нужен бесплатный CAS API key из combot.org — укажите его во вкладке «Бот и доступ» → «CAS API key» (или переменной CAS_API_KEY). Без ключа проверка CAS пропускается"
          checked={draft.spamDb.cas}
          onChange={(v) => setField('spamDb.cas', v)}
        />
        <Toggle
          label="Проверять при входе в чат"
          hint="Сразу после входа участника, до капчи: найден в базе — тихий бан/кик и удаление служебного сообщения о входе"
          checked={draft.spamDb.onJoin}
          onChange={(v) => setField('spamDb.onJoin', v)}
        />
        <Toggle
          label="Перепроверять в песочнице"
          hint="Для непроверенных новичков базы проверяются заново (с учётом кэша) — ловит «спящих» спамеров, попавших в базы позже"
          checked={draft.spamDb.inSandbox}
          onChange={(v) => setField('spamDb.inSandbox', v)}
        />
      </div>
    </Card>
  );
}
