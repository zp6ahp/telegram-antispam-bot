'use client';
import type { AsbPublicUser } from '@/types/domain.ts';
import type { AsbChatData } from '@/types/ui.ts';

import LanguageSwitcher from '../i18n/LanguageSwitcher';
import { useI18n } from '../i18n/I18nProvider';

export interface TopbarProps {
  activeTab: string;
  chatData: AsbChatData | null;
  noChats: boolean;
  user: AsbPublicUser | null;
  dirty: boolean;
  saving: boolean;
  showChatChrome: boolean;
  renderTabs: boolean;
  onOpenSidebar: () => void;
  onRemoveInactive: () => void | Promise<void>;
  onReset: () => void;
  onSave: () => void | Promise<void>;
  onOverview: () => void;
}

export default function Topbar({
  activeTab,
  chatData,
  noChats,
  user,
  dirty,
  saving,
  showChatChrome,
  renderTabs,
  onOpenSidebar,
  onRemoveInactive,
  onReset,
  onSave,
  onOverview,
}: TopbarProps) {
  const { t } = useI18n();
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="btn btn-ghost icon-btn mobile-menu"
          onClick={onOpenSidebar}
          aria-label={t('topbar.openChats')}
        >
          ☰
        </button>
        {chatData && !noChats ? (
          <div className="page-heading">
            <h1 className="page-title">{chatData.info.title}</h1>
            <div className="page-sub">
              <span
                className={`chat-id-badge ${chatData.info.active !== false ? 'is-in' : 'is-out'}`}
                title={`ID: ${chatData.info.id} · ${
                  chatData.info.active !== false
                    ? t('topbar.botInChat')
                    : t('topbar.botNotInChat')
                }`}
              >
                <code>{chatData.info.id}</code>
              </span>
            </div>
          </div>
        ) : (
          <div className="page-heading">
            <h1 className="page-title">{t('topbar.title')}</h1>
            <div className="page-sub">{t('topbar.subtitle')}</div>
          </div>
        )}
      </div>
      <div className="topbar-actions">
        <LanguageSwitcher />
        {chatData && chatData.info.active === false && user?.global && (
          <button
            type="button"
            className="btn btn-ghost btn-danger-ghost"
            onClick={onRemoveInactive}
          >
            {t('topbar.removeInactive')}
          </button>
        )}
        {showChatChrome && (
          <div className="topbar-chrome">
            <button
              type="button"
              className="btn btn-ghost topbar-reset-btn"
              onClick={onReset}
              disabled={!dirty || saving}
            >
              {t('topbar.reset')}
            </button>
            <button
              type="button"
              className={`btn btn-primary topbar-save-btn ${dirty ? 'is-dirty' : 'is-saved'}`}
              onClick={onSave}
              disabled={!dirty || saving}
              aria-live="polite"
            >
              {saving ? t('topbar.saving') : dirty ? t('topbar.save') : t('topbar.saved')}
            </button>
          </div>
        )}
      </div>
      {renderTabs && (
        <button
          type="button"
          className={`btn overview-btn ${activeTab === 'overview' ? 'is-active' : ''}`}
          onClick={onOverview}
          aria-current={activeTab === 'overview' ? 'page' : undefined}
        >
          <span className="tab-icon" aria-hidden="true">
            📊
          </span>
          {t('nav.overview')}
        </button>
      )}
    </header>
  );
}
