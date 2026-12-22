'use client';

export default function Sidebar({ chats, activeChatId, onSelectChat, user, onLogout, open }) {
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-logo">🛡️</div>
        <div>
          <div className="brand-name">AntiSpam Bot</div>
          <div className="brand-sub">панель управления</div>
        </div>
      </div>

      <div className="side-label">
        Чаты <span className="side-count">{chats.length}</span>
      </div>
      <div className="chat-list">
        {!chats.length && <div className="side-empty">Бот пока не добавлен ни в один чат.</div>}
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
              <span className="chat-sub">{c.active ? `ID ${c.id}` : 'бот не в чате'}</span>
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
                ? 'Администратор (пароль)'
                : user?.global
                  ? 'Администратор бота'
                  : 'Администратор чата'}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
          Выйти
        </button>
      </div>
    </aside>
  );
}
