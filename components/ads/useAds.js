'use client';

import { useCallback, useEffect, useState } from 'react';
import { adToPayload, draftToPayload, makeDraft } from './adsFormat';

export default function useAds(chatId) {
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    if (!chatId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ads?chatId=${chatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось загрузить рекламные посты.' });
        setAds([]);
        return;
      }
      setAds(Array.isArray(data.ads) ? data.ads : []);
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при загрузке рекламных постов.' });
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    setDraft(null);
    setNotice(null);
    load();
  }, [chatId, load]);

  const setDraftField = (key, value) =>
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));

  const openEditor = (ad) => {
    setDraft(makeDraft(ad));
    setNotice(null);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const closeEditor = () => setDraft(null);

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
      const res = await fetch('/api/admin/ads', {
        method: draft.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftToPayload(draft, chatId)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось сохранить пост.' });
        return;
      }
      setDraft(null);
      setNotice({ kind: 'ok', text: draft.id ? 'Пост обновлён.' : 'Пост создан.' });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при сохранении.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const res = await fetch('/api/admin/ads', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adToPayload(ad, chatId, { enabled: !(ad.enabled !== false) })),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось изменить статус поста.' });
        return;
      }
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети.' });
    } finally {
      setBusyId('');
    }
  };

  const sendNow = async (ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const res = await fetch('/api/admin/ads/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId, id: ad.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось отправить пост.' });
        await load();
        return;
      }
      setNotice({ kind: 'ok', text: `Пост «${ad.name || 'Без названия'}» отправлен в чат.` });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при отправке.' });
    } finally {
      setBusyId('');
    }
  };

  const remove = async (ad) => {
    if (busyId) return;
    if (!window.confirm(`Удалить рекламный пост «${ad.name || 'Без названия'}»?`)) return;
    setBusyId(ad.id);
    try {
      const res = await fetch(
        `/api/admin/ads?chatId=${chatId}&id=${encodeURIComponent(ad.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setNotice({ kind: 'error', text: data.error || 'Не удалось удалить пост.' });
        return;
      }
      setNotice({ kind: 'ok', text: 'Пост удалён.' });
      await load();
    } catch {
      setNotice({ kind: 'error', text: 'Ошибка сети при удалении.' });
    } finally {
      setBusyId('');
    }
  };

  return {
    ads,
    loading,
    draft,
    saving,
    busyId,
    notice,
    setNotice,
    setDraftField,
    openEditor,
    closeEditor,
    save,
    toggleEnabled,
    sendNow,
    remove,
  };
}
