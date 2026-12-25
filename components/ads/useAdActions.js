'use client';

import { useState } from 'react';
import { saveAdRequest, toggleAdRequest, sendAdRequest, deleteAdRequest } from './adsApi';
import { useI18n } from '../i18n/I18nProvider';

/** CRUD-действия с рекламными постами (сохранение, пауза, отправка, удаление). */
export default function useAdActions(/** @type {any} */ { chatId, draft, setDraft, setNotice, load }) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');

  const save = async () => {
    if (!draft || saving) return;
    if (!draft.text.trim()) {
      setNotice({ kind: 'error', text: t('ads.error.textRequired') });
      return;
    }
    if (draft.schedType === 'once' && !draft.schedRunAtLocal) {
      setNotice({ kind: 'error', text: t('ads.error.dateRequired') });
      return;
    }
    if (draft.schedType === 'weekly' && !draft.schedDays.length) {
      setNotice({ kind: 'error', text: t('ads.error.dayRequired') });
      return;
    }
    setSaving(true);
    try {
      const result = await saveAdRequest(draft, chatId);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? t('ads.error.saveNetwork')
            : result.data.error || t('ads.error.saveFailed'),
        });
        return;
      }
      setDraft(null);
      setNotice({ kind: 'ok', text: draft.id ? t('ads.toast.updated') : t('ads.toast.created') });
      await load();
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (/** @type {any} */ ad) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const result = await toggleAdRequest(ad, chatId);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? t('ads.error.statusNetwork')
            : result.data.error || t('ads.error.statusFailed'),
        });
        return;
      }
      await load();
    } finally {
      setBusyId('');
    }
  };

  const sendNow = async (/** @type {any} */ ad, options = {}) => {
    if (busyId) return;
    setBusyId(ad.id);
    try {
      const result = await sendAdRequest(chatId, ad.id, options);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? t('ads.error.sendNetwork')
            : result.data.error || t('ads.error.sendFailed'),
        });
        await load();
        return;
      }
      setNotice({
        kind: 'ok',
        text: t('ads.toast.sent', { name: ad.name || t('common.unnamed') }),
      });
      await load();
    } finally {
      setBusyId('');
    }
  };

  const remove = async (/** @type {any} */ ad) => {
    if (busyId) return;
    if (!window.confirm(t('ads.confirm.delete', { name: ad.name || t('common.unnamed') }))) return;
    setBusyId(ad.id);
    try {
      const result = await deleteAdRequest(chatId, ad.id);
      if (!result.ok) {
        setNotice({
          kind: 'error',
          text: result.network
            ? t('ads.error.deleteNetwork')
            : result.data.error || t('ads.error.deleteFailed'),
        });
        return;
      }
      setNotice({ kind: 'ok', text: t('ads.toast.deleted') });
      await load();
    } finally {
      setBusyId('');
    }
  };

  return { saving, busyId, save, toggleEnabled, sendNow, remove };
}
