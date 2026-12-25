'use client';
import type { AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbShowToast } from '@/types/ui.ts';

import { useState, type Dispatch, type SetStateAction } from 'react';
import type { AsbChatId } from '@/types/domain.ts';
import { useI18n } from '../i18n/I18nProvider';

interface UseChatActionsInput {
  activeChatId: string | number | null;
  setActiveChatId: (id: AsbChatId | null) => void;
  chatData: AsbChatData | null;
  setChatData: Dispatch<SetStateAction<AsbChatData | null>>;
  setDraft: Dispatch<SetStateAction<AsbSettings | null>>;
  dirty: boolean;
  chatDirty: boolean;
  showToast: AsbShowToast;
  loadMe: (preferred?: string | null) => Promise<void>;
  setTab: Dispatch<SetStateAction<string>>;
  setSidebarOpen: (open: boolean) => void;
}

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
}: UseChatActionsInput) {
  const { t } = useI18n();
  const [refreshing, setRefreshing] = useState(false);

  const selectChat = (id: AsbChatId): void => {
    setSidebarOpen(false);
    if (String(id) === String(activeChatId)) return;
    if (dirty && !window.confirm(t('toast.unsavedSwitchConfirm'))) {
      return;
    }
    setChatData(null);
    setDraft(null);
    setActiveChatId(id);
    setTab((prev: string) => (prev === 'system' || prev === 'overview' ? 'overview' : prev));
  };

  const resetChatDraft = (): void => {
    if (chatData) setDraft(chatData.settings);
  };

  const removeInactiveChat = async (): Promise<void> => {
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

  const refreshChat = async (): Promise<void> => {
    if (!activeChatId) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || t('toast.chatRefreshFailed'), 'error');
        return;
      }
      if (!chatDirty) setDraft(data.chat.settings as AsbSettings);
      setChatData(data.chat as AsbChatData);
    } catch {
      showToast(t('toast.chatRefreshNetworkError'), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return { refreshing, selectChat, resetChatDraft, removeInactiveChat, refreshChat };
}
