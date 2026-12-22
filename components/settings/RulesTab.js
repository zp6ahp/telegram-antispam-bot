'use client';

import { Card, Toggle, Field, TextArea } from '../ui';

export default function RulesTab({ draft, setField }) {
  return (
    <div className="stack">
      <Card
        title="📜 Правила чата"
        subtitle="Показываются по команде /rules, на странице правил и доступны в приветствии через {rules} и {rules_url}."
      >
        <Field label="Текст правил">
          <TextArea
            rows={8}
            value={draft.rules.text}
            onChange={(v) => setField('rules.text', v)}
            placeholder={'1. Без спама и рекламы.\n2. Без оскорблений.\n3. Только по теме чата.'}
          />
        </Field>
      </Card>

      <Card
        title="👋 Приветствие новых участников"
        subtitle="Сообщение, которое получает каждый вступивший в чат."
      >
        <Toggle
          label="Отправлять приветствие"
          checked={draft.welcome.enabled}
          onChange={(v) => setField('welcome.enabled', v)}
        />
        <Field
          label="Текст приветствия"
          hint="Доступны HTML-теги Telegram: <b>, <i>, <a href=…>, <code>. Подстановки: {name} — имя участника со ссылкой, {chat} — название чата, {rules_url} — ссылка на страницу правил, {rules} — текст правил."
        >
          <TextArea
            rows={5}
            value={draft.welcome.text}
            onChange={(v) => setField('welcome.text', v)}
            placeholder={'👋 Добро пожаловать, {name}!\nПожалуйста, ознакомьтесь с <a href="{rules_url}">правилами</a> чата.'}
          />
        </Field>
      </Card>
    </div>
  );
}
