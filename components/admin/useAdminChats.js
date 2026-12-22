'use client';

import { useEffect, useState } from 'react';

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
  const [chatData, setChatData] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const chatDirty = Boolean(
    draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings)
  );
  const dirty = chatDirty || sysDirty;

  // Загрузка выбранного чата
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
          showToast(data.error || 'Не удалось загрузить чат', 'error');
          setChatData(null);
          setDraft(null);
          return;
        }
        setChatData(data.chat);
        setDraft(data.chat.settings);
      } catch {
        if (!cancelled) showToast('Ошибка сети при загрузке чата', 'error');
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
      const next = structuredClone(prev);
      const keys = path.split('.');
      let cur = next;
      for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]];
      cur[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const selectChat = (id) => {
    setSidebarOpen(false);
    if (String(id) === String(activeChatId)) return;
    if (dirty && !window.confirm('Есть несохранённые изменения. Переключить чат без сохранения?')) {
      return;
    }
    setChatData(null);
    setDraft(null);
    setActiveChatId(id);
    setTab((prev) => (prev === 'system' || prev === 'overview' ? 'overview' : prev));
  };

  const resetChatDraft = () => {
    if (chatData) setDraft(chatData.settings);
  };

  const removeInactiveChat = async () => {
    if (!chatData || !activeChatId) return;
    const title = chatData.info.title || 'Без названия';
    const id = chatData.info.id;
    if (
      !window.confirm(
        `Удалить чат «${title}» (ID ${id}) из списка? Его настройки, статистика и журнал будут удалены без возможности восстановления.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Не удалось удалить чат', 'error');
        return;
      }
      setChatData(null);
      setDraft(null);
      setActiveChatId(null);
      showToast('Чат удалён из списка');
      await loadMe();
    } catch {
      showToast('Ошибка сети при удалении чата', 'error');
    }
  };

  const refreshChat = async () => {
    if (!activeChatId) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Не удалось обновить данные', 'error');
        return;
      }
      if (!chatDirty) setDraft(data.chat.settings);
      setChatData(data.chat);
    } catch {
      showToast('Ошибка сети при обновлении', 'error');
    } finally {
      setRefreshing(false);
    }
  };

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
