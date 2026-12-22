'use client';

import { Card } from '../ui';
import useAds from './useAds';
import AdEditor from './AdEditor';
import AdCard from './AdCard';

export default function AdsTab({ chatId, chatTitle }) {
  const {
    ads,
    loading,
    draft,
    saving,
    busyId,
    notice,
    setNotice,
    setDraftField,
    openEditor,
    closeEditor,
    save,
    toggleEnabled,
    sendNow,
    remove,
  } = useAds(chatId);

  const onError = (text) => setNotice({ kind: 'error', text });

  return (
    <div className="stack">
      {notice && (
        <div className={`alert ${notice.kind === 'error' ? 'alert-error' : 'alert-ok'}`}>
          <div className="page-alert-row">
            <span>{notice.text}</span>
            <button type="button" className="alert-close" onClick={() => setNotice(null)}>
              ✕
            </button>
          </div>
        </div>
      )}

      <Card
        title="📣 Рекламные посты"
        subtitle={`Посты от имени бота в чате «${chatTitle || 'выбранный чат'}». Расписание, кнопка, закрепление и автоудаление — в каждом посте. Автозапуск по расписанию настраивается в «Основные → Бот и доступ → Cron».`}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openEditor(null)}
            disabled={!chatId || Boolean(draft)}
          >
            + Новый пост
          </button>
        }
      >
        {draft && (
          <AdEditor
            draft={draft}
            setDraftField={setDraftField}
            saving={saving}
            onSave={save}
            onCancel={closeEditor}
            onError={onError}
          />
        )}

        {loading && !ads.length && !draft ? (
          <div className="empty">Загрузка рекламных постов…</div>
        ) : !ads.length && !draft ? (
          <div className="empty">
            Рекламных постов пока нет. Нажмите «+ Новый пост», чтобы создать первый.
          </div>
        ) : (
          <div className="ad-list">
            {ads.map((ad) => (
              <AdCard
                key={ad.id}
                ad={ad}
                isBusy={busyId === ad.id}
                onSend={() => sendNow(ad)}
                onToggle={() => toggleEnabled(ad)}
                onEdit={() => openEditor(ad)}
                onRemove={() => remove(ad)}
                onForceSend={() => sendNow(ad, { force: true })}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
