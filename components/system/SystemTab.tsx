'use client';
import type { AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import BotCard from './BotCard';
import SecretsCard from './SecretsCard';
import CronCard from './CronCard';
import WebhookCard from './WebhookCard';
import AccessCard from './AccessCard';
import SecurityCard from './SecurityCard';
import { useI18n } from '../i18n/I18nProvider';

export interface SystemTabProps {
  system: AsbSystemView;
  sysDraft: AsbSysDraft;
  setSysField: AsbSetSysField;
  onGenerateSecret: (field: string) => void;
  onApplyWebhook: () => Promise<void>;
  onRefresh: () => Promise<void>;
  webhookBusy: boolean;
}

export default function SystemTab({
  system,
  sysDraft,
  setSysField,
  onGenerateSecret,
  onApplyWebhook,
  onRefresh,
  webhookBusy,
}: SystemTabProps) {
  const { t } = useI18n();
  return (
    <div className="stack">
      {system.storage && !system.storage.configured && (
        <div className="alert alert-error">
          {t('system.storageWarning.1')} <code>UPSTASH_REDIS_REST_URL</code> /{' '}
          <code>UPSTASH_REDIS_REST_TOKEN</code> ({t('system.storageWarning.or')}{' '}
          <code>KV_REST_API_URL</code> / <code>KV_REST_API_TOKEN</code>){t('system.storageWarning.2')}
        </div>
      )}

      {system.secretsUnreadable && (
        <div className="alert alert-warn">{t('system.secretsUnreadable')}</div>
      )}

      <BotCard system={system} sysDraft={sysDraft} setSysField={setSysField} />
      <SecretsCard
        system={system}
        sysDraft={sysDraft}
        setSysField={setSysField}
        onGenerateSecret={onGenerateSecret}
      />
      <CronCard initialCron={system.cron} serverNow={system.serverNow} appUrl={system.appUrl} />
      <WebhookCard
        system={system}
        sysDraft={sysDraft}
        setSysField={setSysField}
        onApplyWebhook={onApplyWebhook}
        onRefresh={onRefresh}
        webhookBusy={webhookBusy}
      />
      <AccessCard system={system} sysDraft={sysDraft} setSysField={setSysField} />
      <SecurityCard system={system} />
    </div>
  );
}
