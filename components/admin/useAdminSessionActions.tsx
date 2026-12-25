'use client';
import type { AsbPublicUser } from '@/types/domain.ts';
import type { AsbChatSummary, AsbPhase, AsbShowToast } from '@/types/ui.ts';

import type { Dispatch, SetStateAction } from 'react';
import type { AsbChatId } from '@/types/domain.ts';
import { useI18n } from '../i18n/I18nProvider';

interface UseAdminSessionActionsInput {
  setUser: Dispatch<SetStateAction<AsbPublicUser | null>>;
  setChats: Dispatch<SetStateAction<AsbChatSummary[]>>;
  setActiveChatId: (id: AsbChatId | null) => void;
  setNotices: Dispatch<SetStateAction<string[]>>;
  setSetupRequired: Dispatch<SetStateAction<boolean>>;
  setSetupCodeConfigured: Dispatch<SetStateAction<boolean>>;
  setAccessWarning: Dispatch<SetStateAction<boolean>>;
  setShowLoginForm: Dispatch<SetStateAction<boolean>>;
  setPhase: Dispatch<SetStateAction<AsbPhase>>;
  clearSystem: () => void;
  loadSystem: () => Promise<unknown>;
  showToast: AsbShowToast;
  onNoChatsGlobal: () => void;
}

/** Действия сессии админки: загрузка /me, выход, вход и завершение первичной настройки. */
export default function useAdminSessionActions({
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
}: UseAdminSessionActionsInput) {
  const { t } = useI18n();

  async function loadMe(preferredChatId: string | null = null): Promise<void> {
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
          setNotices((prev) => (prev.length ? prev : [data.error || t('toast.authNotAuthorized')]));
        }
        return;
      }
      if (!res.ok || !data.ok) {
        setUser(null);
        setPhase('login');
        setNotices((prev) => [...prev, data.error || t('toast.sessionFailed')]);
        return;
      }
      const list = (data.chats || []) as AsbChatSummary[];
      setUser(data.user as AsbPublicUser);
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
      setNotices((prev) => [...prev, t('toast.authNetwork')]);
    }
  }

  const logout = async (): Promise<void> => {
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

  const handleLoggedIn = async (): Promise<void> => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
  };

  const handleSetupDone = async (result: unknown): Promise<void> => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
    const webhookResult =
      result && typeof result === 'object'
        ? (result as { webhookResult?: { ok?: boolean; skipped?: boolean; message?: string } }).webhookResult
        : undefined;
    if (webhookResult?.ok) {
      showToast(t('toast.setupDoneWebhook'));
    } else if (webhookResult && !webhookResult.skipped && webhookResult.message) {
      showToast(t('toast.setupDoneWebhookFailed', { message: webhookResult.message }), 'error');
    } else {
      showToast(t('toast.setupDone'));
    }
  };

  return { loadMe, logout, handleLoggedIn, handleSetupDone };
}
