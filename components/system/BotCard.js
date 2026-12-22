'use client';

import { Card, Field } from '../ui';
import SecretInput from './SecretInput';
import { sourceLabel } from './shared';

export default function BotCard({ system, sysDraft, setSysField }) {
  const bot = system.bot || {};
  return (
    <Card
      title="🤖 Telegram-бот"
      subtitle="Токен от @BotFather. Он только принимается сервером, шифруется и больше никогда не показывается в панели, API и логах."
    >
      <div className="status-line">
        <span className={`pill pill-${bot.botTokenSet ? 'ok' : 'warn'}`}>
          {bot.botTokenSet ? 'Токен задан' : 'Токен не задан'}
        </span>
        <span className={`pill pill-${bot.source === 'panel' ? 'info' : 'muted'}`}>
          {sourceLabel(bot.source)}
        </span>
        {bot.botUsername && (
          <span className="status-note">
            @{bot.botUsername}
            {bot.botId ? ` · ID ${bot.botId}` : ''}
          </span>
        )}
      </div>
      <Field
        label="Токен бота (только для записи)"
        hint="После сохранения поле всегда пустое: токен нельзя посмотреть или получить через API. Пустое поле — оставить текущий токен. Новый токен проверяется через getMe перед сохранением."
      >
      <div className="input-row">
        <SecretInput
          name="bot-token"
          value={sysDraft.botToken}
          onChange={(v) => setSysField('botToken', v)}
          placeholder={
            bot.botTokenSet
              ? 'Сохранён и скрыт — введите новый, чтобы заменить'
              : '123456789:AA…'
          }
        />
      </div>
      </Field>
    </Card>
  );
}
