'use client';
import type { AsbChatId, AsbPublicUser } from '@/types/domain.ts';
import type { AsbChatSummary } from '@/types/ui.ts';

import { useI18n } from '../i18n/I18nProvider';

export interface SidebarProps {
  chats: AsbChatSummary[];
  activeChatId: string | number | null;
  onSelectChat: (id: AsbChatId) => void;
  user: AsbPublicUser | null;
  onLogout: () => void | Promise<void>;
  open: boolean;
}

export default function Sidebar({ chats, activeChatId, onSelectChat, user, onLogout, open }: SidebarProps) {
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
        {chats.map((c) => {
          const active = c.active !== false;
          const statusLabel = active ? t('topbar.botInChat') : t('topbar.botNotInChat');
          return (
            <button
              key={c.id}
              type="button"
              className={`chat-item ${String(c.id) === String(activeChatId) ? 'active' : ''}`}
              onClick={() => onSelectChat(c.id)}
              title={`${c.title} · ID ${c.id}${c.username ? ` · @${c.username}` : ''} · ${statusLabel}`}
            >
              <span className="chat-avatar">{c.type === 'channel' ? '📢' : '👥'}</span>
              <span className="chat-meta">
                <span className="chat-title">{c.title}</span>
                <span className="chat-sub">
                  <span
                    className={`chat-id-badge chat-id-badge-sm ${active ? 'is-in' : 'is-out'}`}
                    title={statusLabel}
                  >
                    ID {c.id}
                  </span>
                  {c.username ? (
                    <span className="chat-username">@{c.username}</span>
                  ) : null}
                </span>
              </span>
            </button>
          );
        })}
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
