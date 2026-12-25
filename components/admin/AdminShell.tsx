'use client';

import Sidebar from './Sidebar';
import AdminToast from './AdminToast';
import AdminMain from './AdminMain';
import type useAdminApp from './useAdminApp';

/** Разметка оболочки админки (сайдбар + основная часть + toast). */
export default function AdminShell({ app }: { app: ReturnType<typeof useAdminApp> }) {
  return (
    <div className="app-shell">
      {app.sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => app.setSidebarOpen(false)} />
      )}
      <Sidebar
        chats={app.chats}
        activeChatId={app.activeChatId}
        onSelectChat={app.selectChat}
        user={app.user}
        onLogout={app.onLogout}
        open={app.sidebarOpen}
      />

      <AdminMain
        activeTab={app.activeTab}
        activeGroup={app.activeGroup}
        groupTabs={app.groupTabs}
        visibleGroups={app.visibleGroups}
        onGroupOpen={app.onGroupOpen}
        setTab={app.setTab}
        user={app.user}
        system={app.system}
        sysDraft={app.sysDraft}
        webhookBusy={app.webhookBusy}
        chatData={app.chatData}
        draft={app.draft}
        chatLoading={app.chatLoading}
        refreshing={app.refreshing}
        onSetSysField={app.setSysField}
        onGenerateSecret={app.generateSecret}
        onApplyWebhook={app.applyWebhook}
        onRefreshSystem={app.refreshSystem}
        onSetField={app.setField}
        onRefreshChat={app.refreshChat}
        noChats={app.noChats}
        dirty={app.dirty}
        saving={app.saving}
        showChatChrome={app.showChatChrome}
        renderTabs={app.renderTabs}
        onOpenSidebar={app.onOpenSidebar}
        onRemoveInactive={app.onRemoveInactive}
        onReset={app.onReset}
        onSave={app.onSave}
        onOverview={app.onOverview}
        notices={app.notices}
        onDismissNotices={app.onDismissNotices}
        accessWarning={app.accessWarning}
        chatsCount={app.chatsCount}
        onOpenSystem={app.onOpenSystem}
      />

      <AdminToast toast={app.toast} />
    </div>
  );
}
