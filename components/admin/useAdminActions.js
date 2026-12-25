'use client';

/** Действия и производные флаги оболочки админки. */
export default function useAdminActions(/** @type {any} */ shell) {
  const { setTab, setSidebarOpen } = shell;

  const resetChanges = () => {
    shell.resetChatDraft();
    shell.resetSystem();
  };

  const onLogout = async () => {
    setSidebarOpen(false);
    setTab('overview');
    await shell.logout();
  };

  return {
    resetChanges,
    onLogout,
    onGroupOpen: (/** @type {any} */ groupId) => shell.openGroup(groupId, setTab),
    onOpenSidebar: () => setSidebarOpen(true),
    onRemoveInactive: shell.removeInactiveChat,
    onReset: resetChanges,
    onSave: shell.save,
    onOverview: () => setTab('overview'),
    onOpenSystem: () => setTab('system'),
    onDismissNotices: () => shell.setNotices([]),
    renderTabs: Boolean(shell.draft && shell.chatData) || Boolean(shell.user?.global),
    showChatChrome:
      Boolean(shell.draft && shell.chatData) ||
      (Boolean(shell.user?.global) && Boolean(shell.system)),
    noChats: !shell.draft || !shell.chatData,
    chatsCount: shell.chats.length,
  };
}
