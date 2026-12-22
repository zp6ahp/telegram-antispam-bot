'use client';

import { useCallback, useEffect, useState } from 'react';
import useSystemSettings from './useSystemSettings';
import useAdminAuth from './useAdminAuth';
import useAdminChats from './useAdminChats';
import useAdminSave from './useAdminSave';
import useAdminNavigation from './useAdminNavigation';

/** Вся логика и состояние админки, вынесенные из AdminApp.js. */
export default function useAdminApp() {
  const [tab, setTab] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, kind = 'ok') => {
    setToast({ message, kind, id: Date.now() });
  }, []);

  const {
    system,
    sysDraft,
    webhookBusy,
    sysDirty,
    loadSystem,
    refreshSystem,
    setSysField,
    generateSecret,
    resetSystem,
    clearSystem,
    saveSystem,
    applyWebhook,
  } = useSystemSettings(showToast);

  const {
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
  } = useAdminAuth({
    showToast,
    loadSystem,
    clearSystem,
    onNoChatsGlobal: () => setTab('system'),
  });

  const {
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
  } = useAdminChats({
    phase,
    activeChatId,
    setActiveChatId,
    showToast,
    loadMe,
    sysDirty,
    setTab,
    setSidebarOpen,
  });

  const { saving, save } = useAdminSave({
    sysDirty,
    sysDraft,
    saveSystem,
    chatDirty,
    draft,
    activeChatId,
    setDraft,
    setChatData,
    showToast,
    setTab,
  });

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  const resetChanges = () => {
    resetChatDraft();
    resetSystem();
  };

  const onLogout = async () => {
    setSidebarOpen(false);
    setTab('overview');
    await logout();
  };

  // Хук вызывается безусловно (до early return в AdminApp) — соблюдаем правила хуков.
  const { visibleGroups, activeTab, activeGroup, groupTabs, openGroup } = useAdminNavigation({ tab, user });
  const renderTabs = Boolean(draft && chatData) || Boolean(user?.global);
  const showChatChrome = Boolean(draft && chatData) || (Boolean(user?.global) && Boolean(system));
  const noChats = !draft || !chatData;

  return {
    phase,
    user,
    chats,
    activeChatId,
    notices,
    setNotices,
    setupRequired,
    setupCodeConfigured,
    accessWarning,
    showLoginForm,
    setShowLoginForm,
    handleLoggedIn,
    handleSetupDone,
    system,
    sysDraft,
    webhookBusy,
    sysDirty,
    setSysField,
    generateSecret,
    refreshSystem,
    applyWebhook,
    chatData,
    draft,
    chatLoading,
    refreshing,
    dirty,
    setField,
    selectChat,
    removeInactiveChat,
    refreshChat,
    saving,
    save,
    sidebarOpen,
    setSidebarOpen,
    toast,
    tab,
    setTab,
    activeTab,
    activeGroup,
    groupTabs,
    visibleGroups,
    onGroupOpen: (groupId) => openGroup(groupId, setTab),
    onOpenSidebar: () => setSidebarOpen(true),
    onRemoveInactive: removeInactiveChat,
    onReset: resetChanges,
    onSave: save,
    onOverview: () => setTab('overview'),
    onOpenSystem: () => setTab('system'),
    onDismissNotices: () => setNotices([]),
    onLogout,
    renderTabs,
    showChatChrome,
    noChats,
    chatsCount: chats.length,
  };
}
