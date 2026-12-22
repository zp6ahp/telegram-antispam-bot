'use client';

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
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="btn btn-ghost icon-btn mobile-menu"
          onClick={onOpenSidebar}
          aria-label="Открыть список чатов"
        >
          ☰
        </button>
        {onSystemTab ? (
          <div className="page-heading">
            <h1 className="page-title">Настройки бота</h1>
            <div className="page-sub">Токен, секреты, доступ и вебхук</div>
          </div>
        ) : chatData && !noChats ? (
          <div className="page-heading">
            <h1 className="page-title">{chatData.info.title}</h1>
            <div className="page-sub">
              ID: <code>{chatData.info.id}</code>
              {chatData.info.username ? ` · @${chatData.info.username}` : ''} ·{' '}
              {chatData.info.active ? 'бот в чате' : 'бот не в чате'}
            </div>
          </div>
        ) : (
          <div className="page-heading">
            <h1 className="page-title">Панель управления</h1>
            <div className="page-sub">Выберите чат в списке слева</div>
          </div>
        )}
      </div>
      <div className="topbar-actions">
        {chatData && chatData.info.active === false && user?.global && (
          <button
            type="button"
            className="btn btn-ghost btn-danger-ghost"
            onClick={onRemoveInactive}
          >
            Удалить из списка
          </button>
        )}
        {dirty && <span className="unsaved">● не сохранено</span>}
        {showChatChrome && (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onReset}
              disabled={!dirty || saving}
            >
              Сбросить
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onSave}
              disabled={!dirty || saving}
            >
              {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
          </>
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
          Обзор
        </button>
      )}
    </header>
  );
}
