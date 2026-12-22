'use client';

import OverviewTab from '../OverviewTab';
import SettingsTabs from '../SettingsTabs';
import LogsTab from '../LogsTab';
import SystemTab from '../SystemTab';
import AdsTab from '../AdsTab';
import NoChatsBlock from './NoChatsBlock';
import { SETTINGS_TABS } from './constants';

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
}) {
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
            <h2>Не удалось загрузить настройки бота</h2>
            <p>
              Проверьте подключение хранилища (Redis) и доступность приложения, затем попробуйте ещё
              раз.
            </p>
            <div className="btn-row" style={{ justifyContent: 'center', marginTop: 14 }}>
              <button type="button" className="btn btn-ghost" onClick={onRefreshSystem}>
                Повторить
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
              <span>Загрузка чата…</span>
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
