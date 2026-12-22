'use client';

import { useState } from 'react';

/** Действия с выбранным чатом: переключение, удаление неактивного, обновление. */
export default function useChatActions({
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
  const [refreshing, setRefreshing] = useState(false);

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

  return { refreshing, selectChat, resetChatDraft, removeInactiveChat, refreshChat };
}
