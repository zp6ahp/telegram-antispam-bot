'use client';
import type { AsbPublicUser, AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbSetField, AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import OverviewTab from '../OverviewTab';
import SettingsTabs from '../SettingsTabs';
import LogsTab from '../LogsTab';
import SystemTab from '../SystemTab';
import AdsTab from '../AdsTab';
import NoChatsBlock from './NoChatsBlock';
import { SETTINGS_TABS } from './constants';
import { useI18n } from '../i18n/I18nProvider';

export interface AdminContentProps {
  activeTab: string;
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
  onTab: (tab: string) => void;
  onRefreshChat: () => Promise<void>;
}

/** Содержимое активной вкладки/подвкладки админки. */
export default function AdminContent({
  activeTab,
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
  onTab,
  onRefreshChat,
}: AdminContentProps) {
  const { t } = useI18n();
  const openSystem = () => onTab('system');

  return (
    <div className="content">
      {activeTab === 'system' &&
        (system && sysDraft ? (
          <SystemTab
            system={system}
            sysDraft={sysDraft}
            setSysField={onSetSysField}
            onGenerateSecret={onGenerateSecret}
            onApplyWebhook={onApplyWebhook}
            onRefresh={onRefreshSystem}
            webhookBusy={webhookBusy}
          />
        ) : (
          <div className="empty-block">
            <div className="empty-icon">⚠️</div>
            <h2>{t('content.systemLoadError')}</h2>
            <p>{t('content.systemLoadErrorHint')}</p>
            <div className="btn-row" style={{ justifyContent: 'center', marginTop: 14 }}>
              <button type="button" className="btn btn-ghost" onClick={onRefreshSystem}>
                {t('content.retry')}
              </button>
            </div>
          </div>
        ))}

      {activeTab === 'overview' &&
        (draft && chatData ? (
          <OverviewTab chatData={chatData} draft={draft} setField={onSetField} onTab={onTab} />
        ) : (
          <NoChatsBlock onOpenSystem={openSystem} />
        ))}

      {activeTab === 'logs' &&
        (draft && chatData ? (
          <LogsTab logs={chatData.logs} onRefresh={onRefreshChat} loading={refreshing} />
        ) : (
          <NoChatsBlock onOpenSystem={openSystem} />
        ))}

      {activeTab === 'ads' &&
        (user?.global ? (
          draft && chatData ? (
            <AdsTab chatId={chatData.info.id} chatTitle={chatData.info.title} />
          ) : chatLoading ? (
            <div className="loading-block">
              <div className="spinner" />
              <span>{t('content.loadingChat')}</span>
            </div>
          ) : (
            <NoChatsBlock onOpenSystem={openSystem} />
          )
        ) : null)}

      {SETTINGS_TABS.includes(activeTab) &&
        (draft ? (
          <SettingsTabs tab={activeTab} draft={draft} setField={onSetField} />
        ) : (
          <NoChatsBlock onOpenSystem={openSystem} />
        ))}
    </div>
  );
}
