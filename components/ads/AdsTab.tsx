'use client';

import { Card } from '../ui';
import useAds from './useAds';
import AdEditor from './AdEditor';
import AdCard from './AdCard';
import { useI18n } from '../i18n/I18nProvider';

export interface AdsTabProps {
  chatId: number;
  chatTitle: string;
}

export default function AdsTab({ chatId, chatTitle }: AdsTabProps) {
  const { t } = useI18n();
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

  const onError = (text: string) => setNotice({ kind: 'error', text });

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
        title={t('ads.title')}
        subtitle={t('ads.subtitle', { chat: chatTitle || t('ads.selectedChat') })}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openEditor(null)}
            disabled={!chatId || Boolean(draft)}
          >
            {t('ads.new')}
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
          <div className="empty">{t('ads.loading')}</div>
        ) : !ads.length && !draft ? (
          <div className="empty">{t('ads.empty')}</div>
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
