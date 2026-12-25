'use client';
import type { AsbPublicUser, AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbNavItem, AsbSetField, AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import AdminHeader from './AdminHeader';
import AdminAlerts from './AdminAlerts';
import AdminFallback from './AdminFallback';
import AdminContent from './AdminContent';
import { GroupNav, SectionNav } from './Navigation';

export interface AdminMainProps {
  activeTab: string;
  activeGroup: string | null;
  groupTabs: AsbNavItem[];
  visibleGroups: AsbNavItem[];
  onGroupOpen: (groupId: string) => void;
  setTab: (tab: string) => void;
  user: AsbPublicUser | null;
  system: AsbSystemView | null;
  sysDraft: AsbSysDraft | null;
  webhookBusy: boolean;
  chatData: AsbChatData | null;
  draft: AsbSettings | null;
  chatLoading: boolean;
  refreshing: boolean;
  onSetSysField: AsbSetSysField;
  onGenerateSecret: (field: string) => void;
  onApplyWebhook: () => Promise<void>;
  onRefreshSystem: () => Promise<void>;
  onSetField: AsbSetField;
  onRefreshChat: () => Promise<void>;
  noChats: boolean;
  dirty: boolean;
  saving: boolean;
  showChatChrome: boolean;
  renderTabs: boolean;
  onOpenSidebar: () => void;
  onRemoveInactive: () => Promise<void>;
  onReset: () => void;
  onSave: () => Promise<void>;
  onOverview: () => void;
  notices: string[];
  onDismissNotices: () => void;
  accessWarning: boolean;
  chatsCount: number;
  onOpenSystem: () => void;
}

export default function AdminMain({
  activeTab,
  activeGroup,
  groupTabs,
  visibleGroups,
  onGroupOpen,
  setTab,
  user,
  system,
  sysDraft,
  webhookBusy,
  chatData,
  draft,
  chatLoading,
  refreshing,
  onSetSysField,
  onGenerateSecret,
  onApplyWebhook,
  onRefreshSystem,
  onSetField,
  onRefreshChat,
  noChats,
  dirty,
  saving,
  showChatChrome,
  renderTabs,
  onOpenSidebar,
  onRemoveInactive,
  onReset,
  onSave,
  onOverview,
  notices,
  onDismissNotices,
  accessWarning,
  chatsCount,
  onOpenSystem,
}: AdminMainProps) {
  return (
    <main className="main">
      <AdminHeader
        activeTab={activeTab}
        chatData={chatData}
        noChats={noChats}
        user={user}
        dirty={dirty}
        saving={saving}
        showChatChrome={showChatChrome}
        renderTabs={renderTabs}
        onOpenSidebar={onOpenSidebar}
        onRemoveInactive={onRemoveInactive}
        onReset={onReset}
        onSave={onSave}
        onOverview={onOverview}
      />

      <AdminAlerts notices={notices} onDismissNotices={onDismissNotices} chatData={chatData} user={user} accessWarning={accessWarning} />

      {renderTabs ? (
        <>
          <GroupNav groups={visibleGroups} activeGroup={activeGroup} onOpen={onGroupOpen} />
          {activeGroup && groupTabs.length > 0 && (
            <SectionNav tabs={groupTabs} activeTab={activeTab} onSelect={setTab} />
          )}
          <AdminContent
            activeTab={activeTab}
            user={user}
            system={system}
            sysDraft={sysDraft}
            webhookBusy={webhookBusy}
            chatData={chatData}
            draft={draft}
            chatLoading={chatLoading}
            refreshing={refreshing}
            onSetSysField={onSetSysField}
            onGenerateSecret={onGenerateSecret}
            onApplyWebhook={onApplyWebhook}
            onRefreshSystem={onRefreshSystem}
            onSetField={onSetField}
            onTab={setTab}
            onRefreshChat={onRefreshChat}
          />
        </>
      ) : (
        <AdminFallback loading={chatLoading} chatsCount={chatsCount} onOpenSystem={onOpenSystem} />
      )}
    </main>
  );
}
