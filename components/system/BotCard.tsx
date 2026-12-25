'use client';
import type { AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import { Card, Field } from '../ui';
import SecretInput from './SecretInput';
import { sourceLabel } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export interface BotCardProps {
  system: AsbSystemView;
  sysDraft: AsbSysDraft;
  setSysField: AsbSetSysField;
}

export default function BotCard({ system, sysDraft, setSysField }: BotCardProps) {
  const { t, locale } = useI18n();
  const bot = system.bot || {};
  return (
    <Card title={t('system.bot.title')} subtitle={t('system.bot.subtitle')}>
      <div className="status-line">
        <span className={`pill pill-${bot.botTokenSet ? 'ok' : 'warn'}`}>
          {bot.botTokenSet ? t('system.bot.tokenSet') : t('system.bot.tokenNotSet')}
        </span>
        <span className={`pill pill-${bot.source === 'panel' ? 'info' : 'muted'}`}>
          {sourceLabel(bot.source, locale)}
        </span>
        {bot.botUsername && (
          <span className="status-note">
            @{bot.botUsername}
            {bot.botId ? ` · ID ${bot.botId}` : ''}
          </span>
        )}
      </div>
      <Field label={t('system.bot.tokenLabel')} hint={t('system.bot.tokenHint')}>
        <div className="input-row">
          <SecretInput
            name="bot-token"
            value={sysDraft.botToken}
            onChange={(v) => setSysField('botToken', v)}
            placeholder={
              bot.botTokenSet ? t('system.bot.placeholderSet') : t('system.bot.placeholderNew')
            }
          />
        </div>
      </Field>
    </Card>
  );
}
