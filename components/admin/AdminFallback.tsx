'use client';

import NoChatsBlock from './NoChatsBlock';
import { useI18n } from '../i18n/I18nProvider';

export interface AdminFallbackProps {
  loading: boolean;
  chatsCount: number;
  onOpenSystem: () => void;
}

export default function AdminFallback({ loading, chatsCount, onOpenSystem }: AdminFallbackProps) {
  const { t } = useI18n();
  if (loading) {
    return (
      <div className="loading-block">
        <div className="spinner" />
        <span>{t('content.loadingChat')}</span>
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
        <h2>{t('fallback.chooseChat')}</h2>
        <p>{t('fallback.chooseChatHint')}</p>
      </div>
    </div>
  );
}
