'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginScreen from './LoginScreen';
import SetupScreen from './SetupScreen';
import Sidebar from './admin/Sidebar';
import AdminToast from './admin/AdminToast';
import AdminMain from './admin/AdminMain';
import useSystemSettings from './admin/useSystemSettings';
import useAdminAuth from './admin/useAdminAuth';
import useAdminChats from './admin/useAdminChats';
import useAdminSave from './admin/useAdminSave';
import useAdminNavigation from './admin/useAdminNavigation';

export default function AdminApp() {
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

  if (phase === 'checking') {
    return (
      <div className="full-center">
        <div className="spinner" />
        <div className="full-center-text">Проверка доступа…</div>
      </div>
    );
  }

  if (phase === 'login') {
    if (setupRequired && !showLoginForm) {
      return (
        <SetupScreen
          setupCodeConfigured={setupCodeConfigured}
          onDone={handleSetupDone}
          onSwitchToLogin={() => setShowLoginForm(true)}
        />
      );
    }
    return <LoginScreen onLoggedIn={handleLoggedIn} notice={notices[0]} />;
  }

  const { visibleGroups, activeTab, activeGroup, groupTabs, openGroup } = useAdminNavigation({ tab, user });
  const onGroupOpen = (groupId) => openGroup(groupId, setTab);
  const renderTabs = Boolean(draft && chatData) || Boolean(user?.global);
  const showChatChrome = Boolean(draft && chatData) || (Boolean(user?.global) && Boolean(system));
  const noChats = !draft || !chatData;

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={selectChat}
        user={user}
        onLogout={onLogout}
        open={sidebarOpen}
      />

      <AdminMain
        activeTab={activeTab}
        activeGroup={activeGroup}
        groupTabs={groupTabs}
        visibleGroups={visibleGroups}
        onGroupOpen={onGroupOpen}
        setTab={setTab}
        user={user}
        system={system}
        sysDraft={sysDraft}
        webhookBusy={webhookBusy}
        chatData={chatData}
        draft={draft}
        chatLoading={chatLoading}
        refreshing={refreshing}
        onSetSysField={setSysField}
        onGenerateSecret={generateSecret}
        onApplyWebhook={applyWebhook}
        onRefreshSystem={refreshSystem}
        onSetField={setField}
        onRefreshChat={refreshChat}
        noChats={noChats}
        dirty={dirty}
        saving={saving}
        showChatChrome={showChatChrome}
        renderTabs={renderTabs}
        onOpenSidebar={() => setSidebarOpen(true)}
        onRemoveInactive={removeInactiveChat}
        onReset={resetChanges}
        onSave={save}
        onOverview={() => setTab('overview')}
        notices={notices}
        onDismissNotices={() => setNotices([])}
        accessWarning={accessWarning}
        chatsCount={chats.length}
        onOpenSystem={() => setTab('system')}
      />

      <AdminToast toast={toast} />
    </div>
  );
}
