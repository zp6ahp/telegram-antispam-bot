'use client';

export default function AdminAlerts({ notices, onDismissNotices, chatData, user, accessWarning = false }) {
  return (
    <>
      {notices.length > 0 && (
        <div className="page-alert">
          <div className="alert alert-warn">
            <span>{notices[0]}</span>
            <button type="button" className="alert-close" onClick={onDismissNotices}>
              ✕
            </button>
          </div>
        </div>
      )}

      {accessWarning && (
        <div className="page-alert">
          <div className="alert alert-warn">
            <span>
              ⚠️ Не удалось проверить права администратора в некоторых чатах (Telegram API временно
              недоступен). Показаны чаты, где права уже были подтверждены; попробуйте обновить позже.
            </span>
          </div>
        </div>
      )}

      {chatData && chatData.info.active === false && (
        <div className="page-alert">
          <div className="alert alert-warn">
            <span>
              ⚠️ Бот сейчас не находится в этом чате. Обычно так бывает после превращения группы в
              супергруппу: у чата сменился ID, и актуальная запись — в списке слева (ID вида{' '}
              <code>-100…</code>). Настройки, статистика и журнал уже перенесены в актуальный чат;
              эту старую запись можно удалить
              {user?.global ? ' кнопкой «Удалить из списка» вверху справа' : ''}.
            </span>
          </div>
        </div>
      )}
    </>
  );
}
