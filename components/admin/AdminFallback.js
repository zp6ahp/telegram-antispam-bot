'use client';

import NoChatsBlock from './NoChatsBlock';

export default function AdminFallback({ loading, chatsCount, onOpenSystem }) {
  if (loading) {
    return (
      <div className="loading-block">
        <div className="spinner" />
        <span>Загрузка чата…</span>
      </div>
    );
  }
  if (!chatsCount) {
    return (
      <div className="content">
        <NoChatsBlock onOpenSystem={onOpenSystem} />
      </div>
    );
  }
  return (
    <div className="content">
      <div className="empty-block">
        <h2>Выберите чат</h2>
        <p>Выберите чат в меню слева, чтобы настроить фильтры и посмотреть статистику.</p>
      </div>
    </div>
  );
}
