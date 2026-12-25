'use client';

import { useState } from 'react';
import useAdminInit from './useAdminInit';
import useAdminSessionActions from './useAdminSessionActions';

/**
 * Авторизация и первичная инициализация панели:
 * состояние сессии + действия из useAdminSessionActions.
 */
export default function useAdminAuth(/** @type {any} */ { showToast, loadSystem, clearSystem, onNoChatsGlobal }) {
  const [phase, setPhase] = useState('checking');
  const [user, setUser] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [notices, setNotices] = useState([]);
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
