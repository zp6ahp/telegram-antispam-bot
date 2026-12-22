'use client';

import { Card, Toggle, Field, NumberInput, TextArea } from '../ui';
import { ActionSelect, listText } from './shared';

export default function LinksCard({ draft, setField }) {
  return (
    <Card
      title="🔗 Ссылки"
      subtitle="Ловит http(s)-ссылки, домены без протокола, www., инвайт-ссылки и (опционально) @username."
    >
      <Toggle
        label="Фильтр ссылок включён"
        checked={draft.links.enabled}
        onChange={(v) => setField('links.enabled', v)}
      />
      <div className="form-grid">
        <Field label="Действие при нарушении">
          <ActionSelect
            value={draft.links.action}
            onChange={(v) => setField('links.action', v)}
          />
        </Field>
        {draft.links.action === 'mute' && (
          <Field label="Длительность мута" hint="В минутах">
            <NumberInput
              value={draft.links.muteMinutes}
              min={1}
              max={525600}
              suffix="мин"
              onChange={(v) => setField('links.muteMinutes', v)}
            />
          </Field>
        )}
      </div>
      <Field
        label="Разрешённые домены"
        hint="По одному в строке. Ссылки на эти домены и все их поддомены разрешены. Например: youtube.com, github.com, ozon.ru."
      >
        <TextArea
          mono
          rows={8}
          value={listText(draft.links.allowDomains)}
          onChange={(v) => setField('links.allowDomains', v)}
          placeholder={'youtube.com\ngithub.com'}
        />
      </Field>
      <div className="stack-sm">
        <Toggle
          label="Разрешить e-mail адреса"
          hint="Если выключить — адреса вида name@mail.ru будут считаться нарушением"
          checked={draft.links.allowEmails}
          onChange={(v) => setField('links.allowEmails', v)}
        />
        <Toggle
          label="Блокировать инвайт-ссылки в другие чаты"
          hint="t.me/+… и t.me/joinchat/… блокируются, даже если t.me есть в разрешённых доменах"
          checked={draft.links.blockInvites}
          onChange={(v) => setField('links.blockInvites', v)}
        />
        <Toggle
          label="Блокировать упоминания @username"
          hint="Любое @имя в сообщении считается рекламой"
          checked={draft.links.blockUsernames}
          onChange={(v) => setField('links.blockUsernames', v)}
        />
      </div>
    </Card>
  );
}
