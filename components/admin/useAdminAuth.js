'use client';

import { useEffect, useState } from 'react';
import { initOnce } from './initOnce';

/**
 * Авторизация и первичная инициализация панели:
 * проверка сессии, вход через Telegram/пароль, мастер первого запуска, выход.
 */
export default function useAdminAuth({ showToast, loadSystem, clearSystem, onNoChatsGlobal }) {
  const [phase, setPhase] = useState('checking');
  const [user, setUser] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [notices, setNotices] = useState([]);
  const [setupRequired, setSetupRequired] = useState(false);
  const [setupCodeConfigured, setSetupCodeConfigured] = useState(true);
  const [accessWarning, setAccessWarning] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);

  async function loadMe(preferredChatId = null) {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setUser(null);
        setChats([]);
        setActiveChatId(null);
        clearSystem();
        setShowLoginForm(false);
        setSetupRequired(Boolean(data.setupRequired));
        setSetupCodeConfigured(data.setupCodeConfigured !== false);
        setAccessWarning(false);
        setPhase('login');
        if (!data.setupRequired) {
          setNotices((prev) => (prev.length ? prev : [data.error || 'Не авторизован.']));
        }
        return;
      }
      if (!res.ok || !data.ok) {
        setUser(null);
        setPhase('login');
        setNotices((prev) => [...prev, data.error || 'Не удалось получить данные сессии.']);
        return;
      }
      const list = data.chats || [];
      setUser(data.user);
      setChats(list);
      setSetupRequired(false);
      setSetupCodeConfigured(true);
      setAccessWarning(Boolean(data.accessWarning));
      setShowLoginForm(false);
      if (data.user.global) await loadSystem();
      else clearSystem();
      setPhase('ready');

      const params = new URLSearchParams(window.location.search);
      const want = preferredChatId ?? params.get('chat');
      const found =
        list.find((c) => String(c.id) === String(want)) ||
        list.find((c) => c.active !== false) ||
        list[0];
      if (found) {
        setActiveChatId(found.id);
      } else {
        setActiveChatId(null);
        if (data.user.global && list.length === 0) onNoChatsGlobal?.();
      }
    } catch {
      setUser(null);
      setPhase('login');
      setNotices((prev) => [...prev, 'Ошибка сети при проверке авторизации.']);
    }
  }

  // Первичная инициализация: вход по initData Telegram WebApp
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { authError, preferredChat } = await initOnce();
        if (!active) return;
        if (authError) {
          setNotices((prev) => (prev.includes(authError) ? prev : [...prev, authError]));
        }
        await loadMe(preferredChat);
      } catch {
        if (active) {
          setPhase('login');
          setNotices((prev) => [...prev, 'Не удалось инициализировать панель.']);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setUser(null);
    setChats([]);
    setActiveChatId(null);
    clearSystem();
    setNotices([]);
    setShowLoginForm(false);
    setPhase('login');
  };

  const handleLoggedIn = async () => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
  };

  const handleSetupDone = async (result) => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
    if (result?.webhookResult?.ok) {
      showToast('Настройка завершена, вебхук применён');
    } else if (result?.webhookResult && !result.webhookResult.skipped && result.webhookResult.message) {
      showToast(`Панель настроена. Вебхук: ${result.webhookResult.message}`, 'error');
    } else {
      showToast('Панель настроена');
    }
  };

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
    loadMe,
    logout,
    handleLoggedIn,
    handleSetupDone,
  };
}
