'use client';
import type { AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbFieldValue, AsbPhase, AsbShowToast } from '@/types/ui.ts';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { AsbChatId } from '@/types/domain.ts';
import useChatActions from './useChatActions';
import { useI18n } from '../i18n/I18nProvider';
import { swapDefaultTemplates } from '@/lib/settings/templates.ts';

interface UseAdminChatsInput {
  phase: AsbPhase;
  activeChatId: string | number | null;
  setActiveChatId: (id: AsbChatId | null) => void;
  showToast: AsbShowToast;
  loadMe: (preferred?: string | null) => Promise<void>;
  sysDirty: boolean;
  setTab: Dispatch<SetStateAction<string>>;
  setSidebarOpen: (open: boolean) => void;
}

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
}: UseAdminChatsInput) {
  const { t } = useI18n();
  const [chatData, setChatData] = useState<AsbChatData | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [draft, setDraft] = useState<AsbSettings | null>(null);

  const chatDirty = Boolean(
    draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings)
  );
  const dirty = chatDirty || sysDirty;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload chat only when phase or activeChatId changes; showToast/t are stable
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
        setChatData(data.chat as AsbChatData);
        setDraft(data.chat.settings as AsbSettings);
      } catch {
        if (!cancelled) showToast(t('toast.chatLoadNetworkError'), 'error');
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, activeChatId]);

  const setField = (path: string, value: AsbFieldValue): void => {
    setDraft((prev) => {
      if (!prev) return prev;
      let next: AsbSettings = structuredClone(prev);
      const keys = path.split('.');
      let cur = next as unknown as Record<string, unknown>;
      for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]] as Record<string, unknown>;
      cur[keys[keys.length - 1]] = value;
      if (path === 'language') {
        next = swapDefaultTemplates(next, value as string) || next;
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
