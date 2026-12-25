'use client';
import type { AsbPublicSystemInfo } from '@/types/domain.ts';
import type { AsbWebhookView } from '@/types/ui.ts';

import { useI18n } from '../i18n/I18nProvider';

export interface WebhookStatusProps {
  webhook?: AsbWebhookView | null;
  bot: AsbPublicSystemInfo['bot'];
}

export default function WebhookStatus({ webhook, bot }: WebhookStatusProps) {
  const { t } = useI18n();
  if (!bot.botTokenSet) {
    return <div className="alert alert-warn">{t('system.webhookStatus.noToken')}</div>;
  }
  if (!webhook || (!webhook.ok && webhook.reason === 'no_token')) {
    return <div className="alert alert-warn">{t('system.webhookStatus.noToken')}</div>;
  }
  if (!webhook.ok) {
    return <div className="alert alert-error">{webhook.message || t('system.webhookStatus.fetchFailed')}</div>;
  }
  const info = webhook.info || {};
  if (webhook.connected) {
    return (
      <div className="alert alert-ok">
        <div>
          <b>{t('system.webhookStatus.connected')}</b>
          <div className="status-note">
            <code>{info.url}</code>
          </div>
          <div className="status-note">
            {t('system.webhookStatus.pending', { n: info.pending_update_count })}{' '}
            {info.last_error_message
              ? t('system.webhookStatus.lastDeliveryError', { message: info.last_error_message })
              : t('system.webhookStatus.noDeliveryErrors')}
          </div>
          {webhook.hasSecret === false && (
            <div className="status-note">{t('system.webhookStatus.noSecretWarning')}</div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="alert alert-warn">
      <div>
        <b>{t('system.webhookStatus.notConnected')}</b>
        {info.url ? (
          <div className="status-note">
            {t('system.webhookStatus.currentTelegram')} <code>{info.url}</code>
          </div>
        ) : null}
        <div className="status-note">
          {t('system.webhookStatus.expected')}{' '}
          <code>{webhook.expectedUrl || t('system.webhookStatus.appUrlMissing')}</code>.{' '}
          {t('system.webhookStatus.applyHint')}
        </div>
        {info.last_error_message && (
          <div className="status-note">
            {t('system.webhookStatus.lastError', { message: info.last_error_message })}
          </div>
        )}
      </div>
    </div>
  );
}
