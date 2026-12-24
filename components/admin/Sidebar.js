'use client';

import { useI18n } from '../i18n/I18nProvider';

export default function Sidebar({ chats, activeChatId, onSelectChat, user, onLogout, open }) {
  const { t } = useI18n();
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-logo">🛡️</div>
        <div>
          <div className="brand-name">AntiSpam Bot</div>
          <div className="brand-sub">{t('sidebar.subtitle')}</div>
        </div>
      </div>

      <div className="side-label">
        {t('sidebar.chats')} <span className="side-count">{chats.length}</span>
      </div>
      <div className="chat-list">
        {!chats.length && <div className="side-empty">{t('sidebar.empty')}</div>}
        {chats.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chat-item ${String(c.id) === String(activeChatId) ? 'active' : ''}`}
            onClick={() => onSelectChat(c.id)}
          >
            <span className="chat-avatar">{c.type === 'channel' ? '📢' : '👥'}</span>
            <span className="chat-meta">
              <span className="chat-title">{c.title}</span>
              <span className="chat-sub">{c.active ? `ID ${c.id}` : t('sidebar.botNotInChat')}</span>
            </span>
            {!c.active && <span className="badge-off">off</span>}
          </button>
        ))}
      </div>

      <div className="sidebar-foot">
        <div className="user-chip">
          <span className="user-avatar">
            {(user?.name || '?').trim().slice(0, 1).toUpperCase()}
          </span>
          <div className="user-meta">
            <div className="user-name">{user?.name}</div>
            <div className="user-role">
              {user?.via === 'password'
                ? t('sidebar.role.password')
                : user?.global
                  ? t('sidebar.role.bot')
                  : t('sidebar.role.chat')}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
          {t('sidebar.logout')}
        </button>
      </div>
    </aside>
  );
}
