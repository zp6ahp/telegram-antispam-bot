'use client';

import { useCallback, useEffect, useState } from 'react';
import { makeDraft } from './adsSerialize';
import { fetchAds } from './adsApi';
import useAdActions from './useAdActions';
import { useI18n } from '../i18n/I18nProvider';

export default function useAds(/** @type {any} */ chatId) {
  const { t } = useI18n();
  const [ads, setAds] = useState(/** @type {any[]} */ ([]));
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(/** @type {any} */ (null));
  const [notice, setNotice] = useState(/** @type {any} */ (null));

  const load = useCallback(async () => {
    if (!chatId) return;
    setLoading(true);
    const result = await fetchAds(chatId);
    if (!result.ok) {
      setNotice({
        kind: 'error',
        text: result.network
          ? t('ads.error.loadNetwork')
          : result.data.error || t('ads.error.loadFailed'),
      });
      setAds([]);
    } else {
      setAds(Array.isArray(result.data.ads) ? result.data.ads : []);
    }
    setLoading(false);
  }, [chatId, t]);

  useEffect(() => {
    setDraft(null);
    setNotice(null);
    load();
  }, [chatId, load]);

  const setDraftField = (/** @type {any} */ key, /** @type {any} */ value) =>
    setDraft((/** @type {any} */ prev) => (prev ? { ...prev, [key]: value } : prev));

  const openEditor = (/** @type {any} */ ad) => {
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
