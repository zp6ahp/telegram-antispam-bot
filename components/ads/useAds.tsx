'use client';
import type { AsbAd } from '@/types/domain.ts';
import type { AsbAdDraft, AsbAdNotice, AsbSetDraftField } from '@/types/ui.ts';

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { makeDraft } from './adsSerialize';
import { fetchAds } from './adsApi';
import useAdActions from './useAdActions';
import { useI18n } from '../i18n/I18nProvider';

export default function useAds(chatId: number | string) {
  const { t } = useI18n();
  const [ads, setAds] = useState<AsbAd[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<AsbAdDraft | null>(null);
  const [notice, setNotice] = useState<AsbAdNotice | null>(null);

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
      setAds(Array.isArray(result.data.ads) ? (result.data.ads as AsbAd[]) : []);
    }
    setLoading(false);
  }, [chatId, t]);

  useEffect(() => {
    setDraft(null);
    setNotice(null);
    load();
  }, [chatId, load]);

  const setDraftField: AsbSetDraftField = (key, value) =>
    setDraft((prev) => (prev ? ({ ...prev, [key]: value } as AsbAdDraft) : prev));

  const openEditor = (ad: AsbAd | null) => {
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
