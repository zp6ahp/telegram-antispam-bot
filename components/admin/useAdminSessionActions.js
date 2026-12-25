'use client';

import { useI18n } from '../i18n/I18nProvider';

/** Действия сессии админки: загрузка /me, выход, вход и завершение первичной настройки. */
export default function useAdminSessionActions(/** @type {any} */ {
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
}) {
  const { t } = useI18n();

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
          setNotices((/** @type {any} */ prev) => (prev.length ? prev : [data.error || t('toast.authNotAuthorized')]));
        }
        return;
      }
      if (!res.ok || !data.ok) {
        setUser(null);
        setPhase('login');
        setNotices((/** @type {any} */ prev) => [...prev, data.error || t('toast.sessionFailed')]);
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
        list.find((/** @type {any} */ c) => String(c.id) === String(want)) ||
        list.find((/** @type {any} */ c) => c.active !== false) ||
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
      setNotices((/** @type {any} */ prev) => [...prev, t('toast.authNetwork')]);
    }
  }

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

  const handleSetupDone = async (/** @type {any} */ result) => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
    if (result?.webhookResult?.ok) {
      showToast(t('toast.setupDoneWebhook'));
    } else if (result?.webhookResult && !result.webhookResult.skipped && result.webhookResult.message) {
      showToast(t('toast.setupDoneWebhookFailed', { message: result.webhookResult.message }), 'error');
    } else {
      showToast(t('toast.setupDone'));
    }
  };

  return { loadMe, logout, handleLoggedIn, handleSetupDone };
}
