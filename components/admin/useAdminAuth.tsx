'use client';
import type { AsbPublicUser } from '@/types/domain.ts';
import type { AsbChatSummary, AsbPhase, AsbShowToast } from '@/types/ui.ts';

import { useState } from 'react';
import useAdminInit from './useAdminInit';
import useAdminSessionActions from './useAdminSessionActions';

/**
 * Авторизация и первичная инициализация панели:
 * состояние сессии + действия из useAdminSessionActions.
 */
interface UseAdminAuthInput {
  showToast: AsbShowToast;
  loadSystem: () => Promise<unknown>;
  clearSystem: () => void;
  onNoChatsGlobal: () => void;
}

export default function useAdminAuth({ showToast, loadSystem, clearSystem, onNoChatsGlobal }: UseAdminAuthInput) {
  const [phase, setPhase] = useState<AsbPhase>('checking');
  const [user, setUser] = useState<AsbPublicUser | null>(null);
  const [chats, setChats] = useState<AsbChatSummary[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | number | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [setupRequired, setSetupRequired] = useState(false);
  const [setupCodeConfigured, setSetupCodeConfigured] = useState(true);
  const [accessWarning, setAccessWarning] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);

  const actions = useAdminSessionActions({
    setUser,
    setChats,
    setActiveChatId,
    setNotices,
    setSetupRequired,
    setSetupCodeConfigured,
    setAccessWarning,
    setShowLoginForm,
    setPhase,
    clearSystem,
    loadSystem,
    showToast,
    onNoChatsGlobal,
  });

  useAdminInit({ loadMe: actions.loadMe, setNotices, setPhase });

  return {
    phase,
    user,
    chats,
    activeChatId,
    setActiveChatId,
    notices,
    setNotices,
    setupRequired,
    setupCodeConfigured,
    accessWarning,
    showLoginForm,
    setShowLoginForm,
    ...actions,
  };
}
