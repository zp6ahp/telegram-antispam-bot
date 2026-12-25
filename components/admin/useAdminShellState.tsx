'use client';
import type { AsbToastData } from '@/types/ui.ts';

import { useCallback, useEffect, useState } from 'react';
import useSystemSettings from './useSystemSettings';
import useAdminAuth from './useAdminAuth';
import useAdminChats from './useAdminChats';
import useAdminSave from './useAdminSave';
import useAdminNavigation from './useAdminNavigation';

/** Состояние оболочки админки и композиция доменных хуков. */
export default function useAdminShellState() {
  const [tab, setTab] = useState<string>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<AsbToastData | null>(null);

  const showToast = useCallback((message: string, kind = 'ok') => {
    setToast({ message, kind, id: Date.now() });
  }, []);

  const systemState = useSystemSettings(showToast);
  const auth = useAdminAuth({
    showToast,
    loadSystem: systemState.loadSystem,
    clearSystem: systemState.clearSystem,
    onNoChatsGlobal: () => setTab('system'),
  });
  const chatsState = useAdminChats({
    phase: auth.phase,
    activeChatId: auth.activeChatId,
    setActiveChatId: auth.setActiveChatId,
    showToast,
    loadMe: auth.loadMe,
    sysDirty: systemState.sysDirty,
    setTab,
    setSidebarOpen,
  });
  const saveState = useAdminSave({
    sysDirty: systemState.sysDirty,
    sysDraft: systemState.sysDraft,
    saveSystem: systemState.saveSystem,
    chatDirty: chatsState.chatDirty,
    draft: chatsState.draft,
    activeChatId: auth.activeChatId,
    setDraft: chatsState.setDraft,
    setChatData: chatsState.setChatData,
    showToast,
    setTab,
  });

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const nav = useAdminNavigation({ tab, user: auth.user });

  return {
    tab,
    setTab,
    sidebarOpen,
    setSidebarOpen,
    toast,
    setToast,
    showToast,
    ...systemState,
    ...auth,
    ...chatsState,
    ...saveState,
    ...nav,
  };
}
