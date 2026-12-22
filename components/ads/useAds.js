'use client';

import { useCallback, useEffect, useState } from 'react';
import { makeDraft } from './adsSerialize';
import { fetchAds } from './adsApi';
import useAdActions from './useAdActions';

export default function useAds(chatId) {
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    if (!chatId) return;
    setLoading(true);
    const result = await fetchAds(chatId);
    if (!result.ok) {
      setNotice({
        kind: 'error',
        text: result.network
          ? 'Ошибка сети при загрузке рекламных постов.'
          : result.data.error || 'Не удалось загрузить рекламные посты.',
      });
      setAds([]);
    } else {
      setAds(Array.isArray(result.data.ads) ? result.data.ads : []);
    }
    setLoading(false);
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

  const { saving, busyId, save, toggleEnabled, sendNow, remove } = useAdActions({
    chatId,
    draft,
    setDraft,
    setNotice,
    load,
  });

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
