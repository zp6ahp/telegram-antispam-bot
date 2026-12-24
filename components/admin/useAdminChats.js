'use client';

import { useEffect, useState } from 'react';
import useChatActions from './useChatActions';
import { useI18n } from '../i18n/I18nProvider';
import { swapDefaultTemplates } from '@/lib/settings/templates.js';

/**
 * Данные выбранного чата: загрузка, черновик настроек, сохранение изменений
 * на уровне чата, обновление и удаление неактивного чата из списка.
 */
export default function useAdminChats({
  phase,
  activeChatId,
  setActiveChatId,
  showToast,
  loadMe,
  sysDirty,
  setTab,
  setSidebarOpen,
}) {
  const { t } = useI18n();
  const [chatData, setChatData] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [draft, setDraft] = useState(null);

  const chatDirty = Boolean(
    draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings)
  );
  const dirty = chatDirty || sysDirty;

  useEffect(() => {
    if (phase !== 'ready' || !activeChatId) {
      setChatData(null);
      setDraft(null);
      setChatLoading(false);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      setChatLoading(true);
      try {
        const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          showToast(data.error || t('toast.chatLoadFailed'), 'error');
          setChatData(null);
          setDraft(null);
          return;
        }
        setChatData(data.chat);
        setDraft(data.chat.settings);
      } catch {
        if (!cancelled) showToast(t('toast.chatLoadNetworkError'), 'error');
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeChatId]);

  const setField = (path, value) => {
    setDraft((prev) => {
      if (!prev) return prev;
      let next = structuredClone(prev);
      const keys = path.split('.');
      let cur = next;
      for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]];
      cur[keys[keys.length - 1]] = value;
      if (path === 'language') {
        next = swapDefaultTemplates(next, value);
      }
      return next;
    });
  };

  const { refreshing, selectChat, resetChatDraft, removeInactiveChat, refreshChat } = useChatActions({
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
  });

  return {
    chatData,
    setChatData,
    draft,
    setDraft,
    chatLoading,
    refreshing,
    chatDirty,
    dirty,
    setField,
    selectChat,
    resetChatDraft,
    removeInactiveChat,
    refreshChat,
  };
}
