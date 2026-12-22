'use client';

import { useState } from 'react';
import { saveAdRequest, toggleAdRequest, sendAdRequest, deleteAdRequest } from './adsApi';

/** CRUD-действия с рекламными постами (сохранение, пауза, отправка, удаление). */
export default function useAdActions({ chatId, draft, setDraft, setNotice, load }) {
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');

  const save = async () => {
    if (!draft || saving) return;
    if (!draft.text.trim()) {
      setNotice({ kind: 'error', text: 'Введите текст сообщения.' });
      return;
    }
    if (draft.schedType === 'once' && !draft.schedRunAtLocal) {
      setNotice({ kind: 'error', text: 'Укажите дату и время отправки.' });
      return;
    }
    if (draft.schedType === 'weekly' && !draft.schedDays.length) {
      setNotice({ kind: 'error', text: 'Выберите хотя бы один день недели.' });
      return;
    }
    setSaving(true);
    try {
      const result = await saveAdRequest(draft, chatId);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? 'Ошибка сети при сохранении.'
            : result.data.error || 'Не удалось сохранить пост.',
        });
        return;
      }
      setDraft(null);
      setNotice({ kind: 'ok', text: draft.id ? 'Пост обновлён.' : 'Пост создан.' });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const result = await toggleAdRequest(ad, chatId);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? 'Ошибка сети.'
            : result.data.error || 'Не удалось изменить статус поста.',
        });
        return;
      }
      await load();
    } finally {
      setBusyId('');
    }
  };

  const sendNow = async (ad, options = {}) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const result = await sendAdRequest(chatId, ad.id, options);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? 'Ошибка сети при отправке.'
            : result.data.error || 'Не удалось отправить пост.',
        });
        await load();
        return;
      }
      setNotice({ kind: 'ok', text: `Пост «${ad.name || 'Без названия'}» отправлен в чат.` });
      await load();
    } finally {
      setBusyId('');
    }
  };

  const remove = async (ad) => {
    if (busyId) return;
    if (!window.confirm(`Удалить рекламный пост «${ad.name || 'Без названия'}»?`)) return;
    setBusyId(ad.id);
    try {
      const result = await deleteAdRequest(chatId, ad.id);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? 'Ошибка сети при удалении.'
            : result.data.error || 'Не удалось удалить пост.',
        });
        return;
      }
      setNotice({ kind: 'ok', text: 'Пост удалён.' });
      await load();
    } finally {
      setBusyId('');
    }
  };

  return { saving, busyId, save, toggleEnabled, sendNow, remove };
}
