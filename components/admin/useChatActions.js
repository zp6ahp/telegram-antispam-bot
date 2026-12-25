'use client';

import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';

/** Действия с выбранным чатом: переключение, удаление неактивного, обновление. */
export default function useChatActions(/** @type {any} */ {
  activeChatId,
  setActiveChatId,
  chatData,
  setChatData,
  setDraft,
  dirty,
  chatDirty,
  showToast,
  loadMe,
  setTab,
  setSidebarOpen,
}) {
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState(false);

  const selectChat = (/** @type {any} */ id) => {
    setSidebarOpen(false);
    if (String(id) === String(activeChatId)) return;
    if (dirty && !window.confirm(t('toast.unsavedSwitchConfirm'))) {
      return;
    }
    setChatData(null);
    setDraft(null);
    setActiveChatId(id);
    setTab((/** @type {any} */ prev) => (prev === 'system' || prev === 'overview' ? 'overview' : prev));
  };

  const resetChatDraft = () => {
    if (chatData) setDraft(chatData.settings);
  };

  const removeInactiveChat = async () => {
    if (!chatData || !activeChatId) return;
    const title = chatData.info.title || t('common.unnamed');
    const id = chatData.info.id;
    if (!window.confirm(t('toast.chatDeleteConfirm', { title, id }))) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || t('toast.chatDeleteFailed'), 'error');
        return;
      }
      setChatData(null);
      setDraft(null);
      setActiveChatId(null);
      showToast(t('toast.chatDeleted'));
      await loadMe();
    } catch {
      showToast(t('toast.chatDeleteNetworkError'), 'error');
    }
  };

  const refreshChat = async () => {
    if (!activeChatId) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || t('toast.chatRefreshFailed'), 'error');
        return;
      }
      if (!chatDirty) setDraft(data.chat.settings);
      setChatData(data.chat);
    } catch {
      showToast(t('toast.chatRefreshNetworkError'), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return { refreshing, selectChat, resetChatDraft, removeInactiveChat, refreshChat };
}
