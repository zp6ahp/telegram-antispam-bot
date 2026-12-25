'use client';
import type { AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import { Card, Field, TextInput } from '../ui';
import WebhookStatus from './WebhookStatus';
import { useI18n } from '../i18n/I18nProvider';

export interface WebhookCardProps {
  system: AsbSystemView;
  sysDraft: AsbSysDraft;
  setSysField: AsbSetSysField;
  onApplyWebhook: () => void | Promise<void>;
  onRefresh: () => void | Promise<void>;
  webhookBusy: boolean;
}

export default function WebhookCard({
  system,
  sysDraft,
  setSysField,
  onApplyWebhook,
  onRefresh,
  webhookBusy,
}: WebhookCardProps) {
  const { t } = useI18n();
  const bot = system.bot || {};
  const ws = system.webhookSecret || {};
  return (
    <Card
      title={t('system.webhook.title')}
      subtitle={t('system.webhook.subtitle')}
      actions={
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onApplyWebhook}
            disabled={webhookBusy || !bot.botTokenSet || !ws.set}
          >
            {webhookBusy ? t('system.webhook.applying') : t('system.webhook.apply')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={webhookBusy}>
            {t('system.webhook.refreshStatus')}
          </button>
        </div>
      }
    >
      <WebhookStatus webhook={system.webhook} bot={bot} />
      <div className="field-hint">{t('system.webhook.buttonHint')}</div>

      <Field
        label={t('system.webhook.appUrl.label')}
        hint={t('system.webhook.appUrl.hint')}
      >
        <TextInput
          value={sysDraft.appUrl}
          onChange={(v) => setSysField('appUrl', v)}
          placeholder={system.detectedAppUrl || 'https://my-bot.vercel.app'}
          mono
        />
      </Field>
      <div className="status-line">
        <span className="status-note">
          {t('system.webhook.nowUsed')} <code>{system.appUrl || t('system.webhook.notSet')}</code>
        </span>
        <span className={`pill pill-${system.appUrlSource === 'panel' ? 'info' : 'muted'}`}>
          {system.appUrlSource === 'panel'
            ? t('system.webhook.sourcePanel')
            : system.appUrlSource === 'env'
              ? t('system.webhook.sourceEnv')
              : t('system.webhook.notSet')}
        </span>
      </div>
    </Card>
  );
}
