'use client';

import LanguageSwitcher from '../i18n/LanguageSwitcher';
import { useI18n } from '../i18n/I18nProvider';

export default function Topbar({
  activeTab,
  onSystemTab,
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
}) {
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
        {onSystemTab ? (
          <div className="page-heading">
            <h1 className="page-title">{t('topbar.systemTitle')}</h1>
            <div className="page-sub">{t('topbar.systemSubtitle')}</div>
          </div>
        ) : chatData && !noChats ? (
          <div className="page-heading">
            <h1 className="page-title">{chatData.info.title}</h1>
            <div className="page-sub">
              ID: <code>{chatData.info.id}</code>
              {chatData.info.username ? ` · @${chatData.info.username}` : ''} ·{' '}
              {chatData.info.active ? t('topbar.botInChat') : t('topbar.botNotInChat')}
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
