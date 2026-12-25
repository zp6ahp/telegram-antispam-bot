'use client';

import { useI18n } from '../i18n/I18nProvider';

export interface NoChatsBlockProps {
  onOpenSystem: () => void;
}

export default function NoChatsBlock({ onOpenSystem }: NoChatsBlockProps) {
  const { t } = useI18n();
  return (
    <div className="empty-block">
      <div className="empty-icon">👥</div>
      <h2>{t('noChats.title')}</h2>
      <p>{t('noChats.body')}</p>
      <p>
        {t('noChats.body2')}{' '}
        <button type="button" className="link-btn" onClick={onOpenSystem}>
          {t('noChats.botAccess')}
        </button>
        .
      </p>
    </div>
  );
}
