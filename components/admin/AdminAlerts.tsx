'use client';
import type { AsbPublicUser } from '@/types/domain.ts';
import type { AsbChatData } from '@/types/ui.ts';

import { useI18n } from '../i18n/I18nProvider';

export interface AdminAlertsProps {
  notices: string[];
  onDismissNotices: () => void;
  chatData: AsbChatData | null;
  user: AsbPublicUser | null;
  accessWarning?: boolean;
}

export default function AdminAlerts({
  notices,
  onDismissNotices,
  chatData,
  user,
  accessWarning = false,
}: AdminAlertsProps) {
  const { t } = useI18n();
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
            <span>{t('alerts.accessWarning')}</span>
          </div>
        </div>
      )}

      {chatData && chatData.info.active === false && (
        <div className="page-alert">
          <div className="alert alert-warn">
            <span>
              {t('alerts.inactive.1')} <code>-100…</code>
              {t('alerts.inactive.2')}
              {user?.global ? t('alerts.inactive.3') : ''}
              {t('alerts.inactive.end')}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
