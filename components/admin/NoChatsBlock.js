'use client';

export default function NoChatsBlock({ onOpenSystem }) {
  return (
    <div className="empty-block">
      <div className="empty-icon">👥</div>
      <h2>Бот пока не добавлен в чаты</h2>
      <p>
        Добавьте бота в группу и выдайте ему права администратора (удаление сообщений, ограничение
        участников, закрепление сообщений). После этого чат появится в списке слева.
      </p>
      <p>
        Токен бота, секреты и доступ настраиваются на вкладке{' '}
        <button type="button" className="link-btn" onClick={onOpenSystem}>
          «Бот и доступ»
        </button>
        .
      </p>
    </div>
  );
}
