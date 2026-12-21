'use client';

import { Card, Toggle, Field, NumberInput, TextArea, Select } from './ui';
import {
  FILTER_ACTIONS,
  FILTER_ACTIONS_RU,
  WARN_ACTIONS,
  WARN_ACTIONS_RU,
  CAPTCHA_MODES,
  CAPTCHA_MODES_RU,
  CAPTCHA_FAIL_ACTIONS,
  CAPTCHA_FAIL_ACTIONS_RU,
  SPAMDB_ACTIONS,
  SPAMDB_ACTIONS_RU,
} from '@/lib/settings';

const opts = (values, labels) => values.map((v) => ({ value: v, label: labels[v] }));
const listText = (v) => (Array.isArray(v) ? v.join('\n') : String(v ?? ''));

function ActionSelect({ value, onChange }) {
  return (
    <Select value={value} onChange={onChange} options={opts(FILTER_ACTIONS, FILTER_ACTIONS_RU)} />
  );
}

export default function SettingsTabs({ tab, draft, setField }) {
  if (tab === 'links') {
    return (
      <div className="stack">
        <Card
          title="🔗 Фильтр ссылок"
          subtitle="Ловит http(s)-ссылки, домены без протокола, www., инвайт-ссылки и (опционально) @username."
        >
          <Toggle
            label="Фильтр включён"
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
      </div>
    );
  }

  if (tab === 'antiflood') {
    return (
      <div className="stack">
        <Card
          title="🌊 Антифлуд"
          subtitle="Срабатывает, когда пользователь отправляет слишком много сообщений за короткое время."
        >
          <Toggle
            label="Антифлуд включён"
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

        <Card
          title="🔁 Дубликаты сообщений"
          subtitle="Наказание за многократный повтор одного и того же текста."
        >
          <Toggle
            label="Фильтр дубликатов включён"
            checked={draft.duplicates.enabled}
            onChange={(v) => setField('duplicates.enabled', v)}
          />
          <div className="form-grid">
            <Field label="Сколько повторов" hint="Одинаковых сообщений за окно">
              <NumberInput
                value={draft.duplicates.count}
                min={2}
                max={50}
                suffix="раз"
                onChange={(v) => setField('duplicates.count', v)}
              />
            </Field>
            <Field label="Окно времени">
              <NumberInput
                value={draft.duplicates.windowSec}
                min={5}
                max={3600}
                suffix="сек"
                onChange={(v) => setField('duplicates.windowSec', v)}
              />
            </Field>
            <Field label="Действие при нарушении">
              <ActionSelect
                value={draft.duplicates.action}
                onChange={(v) => setField('duplicates.action', v)}
              />
            </Field>
            {draft.duplicates.action === 'mute' && (
              <Field label="Длительность мута" hint="В минутах">
                <NumberInput
                  value={draft.duplicates.muteMinutes}
                  min={1}
                  max={525600}
                  suffix="мин"
                  onChange={(v) => setField('duplicates.muteMinutes', v)}
                />
              </Field>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (tab === 'text') {
    return (
      <div className="stack">
        <div className="tab-note">
          🛑 <b>СТОП</b> — фильтры текста и содержимого сообщений: стоп-слова, КАПС, эмодзи-спам,
          пересылки из каналов и сообщения от имени каналов.
        </div>

        <Card
          title="🚫 Стоп-слова"
          subtitle="Слова и фразы, за которые бот удаляет сообщение и/или наказывает автора."
        >
          <Toggle
            label="Фильтр стоп-слов включён"
            checked={draft.stopWords.enabled}
            onChange={(v) => setField('stopWords.enabled', v)}
          />
          <div className="form-grid">
            <Field label="Действие при нарушении">
              <ActionSelect
                value={draft.stopWords.action}
                onChange={(v) => setField('stopWords.action', v)}
              />
            </Field>
            {draft.stopWords.action === 'mute' && (
              <Field label="Длительность мута" hint="В минутах">
                <NumberInput
                  value={draft.stopWords.muteMinutes}
                  min={1}
                  max={525600}
                  suffix="мин"
                  onChange={(v) => setField('stopWords.muteMinutes', v)}
                />
              </Field>
            )}
          </div>
          <div className="stack-sm">
            <Toggle
              label="Искать подстроку"
              hint="Ловит словоформы: «казино» сработает на «казиношки». Выключите для точного совпадения по слову."
              checked={draft.stopWords.matchSubstring}
              onChange={(v) => setField('stopWords.matchSubstring', v)}
            />
            <Toggle
              label="Режим регулярных выражений"
              hint="Каждая строка — отдельное регулярное выражение (JavaScript RegExp, флаги i и u)."
              checked={draft.stopWords.useRegex}
              onChange={(v) => setField('stopWords.useRegex', v)}
            />
          </div>
          <Field
            label={
              draft.stopWords.useRegex
                ? 'Регулярные выражения (по одному на строке)'
                : 'Слова и фразы (по одному на строке)'
            }
            hint="Регистр не важен. Латинские двойники (a, e, o, p, c…) и символы нулевой ширины нормализуются автоматически."
          >
            <TextArea
              mono
              rows={10}
              value={listText(draft.stopWords.words)}
              onChange={(v) => setField('stopWords.words', v)}
              placeholder={'казино\nпромокод\nпереходите по ссылке'}
            />
          </Field>
        </Card>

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

        <Card
          title="😀 Эмодзи-спам"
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
      </div>
    );
  }

  if (tab === 'newbies') {
    return (
      <div className="stack">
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
      </div>
    );
  }

  if (tab === 'rules') {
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

  if (tab === 'captcha') {
    return (
      <div className="stack">
        <Card
          title="🤖 Капча для новых участников"
          subtitle="Новичок не сможет писать в чат, пока не подтвердит, что он человек. Если не пройдёт проверку — бот применит выбранное действие."
        >
          <Toggle
            label="Капча включена"
            hint="Требуются права администратора: ограничение участников и удаление сообщений"
            checked={draft.captcha.enabled}
            onChange={(v) => setField('captcha.enabled', v)}
          />
          <div className="form-grid">
            <Field label="Тип проверки">
              <Select
                value={draft.captcha.mode}
                onChange={(v) => setField('captcha.mode', v)}
                options={opts(CAPTCHA_MODES, CAPTCHA_MODES_RU)}
              />
            </Field>
            <Field label="Время на прохождение" hint="От 35 секунд до 1 часа">
              <NumberInput
                value={draft.captcha.timeoutSec}
                min={35}
                max={3600}
                suffix="сек"
                onChange={(v) => setField('captcha.timeoutSec', v)}
              />
            </Field>
            <Field label="Если капча не пройдена">
              <Select
                value={draft.captcha.failAction}
                onChange={(v) => setField('captcha.failAction', v)}
                options={opts(CAPTCHA_FAIL_ACTIONS, CAPTCHA_FAIL_ACTIONS_RU)}
              />
            </Field>
          </div>
        </Card>
      </div>
    );
  }

  if (tab === 'warnings') {
    return (
      <div className="stack">
        <Card
          title="⚠️ Система предупреждений"
          subtitle="Когда пользователь набирает максимум предупреждений, бот автоматически применяет наказание и сбрасывает счётчик."
        >
          <div className="form-grid">
            <Field label="Максимум предупреждений" hint="После этого числа — наказание">
              <NumberInput
                value={draft.warnings.max}
                min={1}
                max={20}
                suffix="шт."
                onChange={(v) => setField('warnings.max', v)}
              />
            </Field>
            <Field label="Наказание при лимите">
              <Select
                value={draft.warnings.action}
                onChange={(v) => setField('warnings.action', v)}
                options={opts(WARN_ACTIONS, WARN_ACTIONS_RU)}
              />
            </Field>
            {draft.warnings.action === 'mute' && (
              <Field label="Длительность мута" hint="В минутах">
                <NumberInput
                  value={draft.warnings.muteMinutes}
                  min={1}
                  max={525600}
                  suffix="мин"
                  onChange={(v) => setField('warnings.muteMinutes', v)}
                />
              </Field>
            )}
            <Field label="Срок действия предупреждений" hint="Через сколько дней предупреждение сгорает">
              <NumberInput
                value={draft.warnings.expireDays}
                min={1}
                max={365}
                suffix="дн."
                onChange={(v) => setField('warnings.expireDays', v)}
              />
            </Field>
          </div>
        </Card>
      </div>
    );
  }

  return null;
}
