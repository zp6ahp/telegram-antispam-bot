'use client';

import { Card, Toggle, Field, NumberInput, TextArea } from '../ui';
import { ActionSelect, listText } from './shared';

export default function StopWordsCard({ draft, setField }) {
  return (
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
  );
}
