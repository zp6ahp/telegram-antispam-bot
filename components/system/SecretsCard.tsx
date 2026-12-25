'use client';
import type { AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import { Card, Field } from '../ui';
import SecretInput from './SecretInput';
import { sourceLabel } from './shared';
import { useI18n } from '../i18n/I18nProvider';

export interface SecretsCardProps {
  system: AsbSystemView;
  sysDraft: AsbSysDraft;
  setSysField: AsbSetSysField;
  onGenerateSecret: (field: string) => void;
}

export default function SecretsCard({ system, sysDraft, setSysField, onGenerateSecret }: SecretsCardProps) {
  const { t, locale } = useI18n();
  const ws = system.webhookSecret || {};
  const ss = system.setupSecret || {};
  const cas = system.cas || {};
  return (
    <Card title={t('system.secrets.title')} subtitle={t('system.secrets.subtitle')}>
      <Field
        label={t('system.secrets.webhook.label')}
        hint={
          <>
            <span className="hint-lead">{t('system.secrets.webhook.lead')}</span>{' '}
            {t('system.secrets.webhook.rest')}
          </>
        }
      >
        <div className="status-line">
          <span className={`pill pill-${ws.set ? 'ok' : 'warn'}`}>
            {ws.set ? t('system.secrets.set') : t('system.secrets.notSet')}
          </span>
          <span className={`pill pill-${ws.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(ws.source, locale)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="webhook-secret"
            value={sysDraft.webhookSecret}
            onChange={(v) => setSysField('webhookSecret', v)}
            placeholder={ws.set ? t('system.secrets.placeholderHidden') : t('system.secrets.placeholderGenerate')}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onGenerateSecret('webhookSecret')}
          >
            {t('common.generate')}
          </button>
        </div>
      </Field>

      <Field
        label={t('system.secrets.setup.label')}
        hint={
          <>
            <span className="hint-lead">{t('system.secrets.setup.lead')}</span>{' '}
            {t('system.secrets.setup.rest')}
          </>
        }
      >
        <div className="status-line">
          <span className={`pill pill-${ss.set ? 'ok' : 'warn'}`}>
            {ss.set ? t('system.secrets.set') : t('system.secrets.notSet')}
          </span>
          <span className={`pill pill-${ss.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(ss.source, locale)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="setup-secret"
            value={sysDraft.setupSecret}
            onChange={(v) => setSysField('setupSecret', v)}
            placeholder={ss.set ? t('system.secrets.placeholderHidden') : t('common.optical')}
          />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onGenerateSecret('setupSecret')}
          >
            {t('common.generate')}
          </button>
        </div>
      </Field>
      <Field label={t('system.secrets.cas.label')} hint={t('system.secrets.cas.hint')}>
        <div className="status-line">
          <span className={`pill pill-${cas.keySet ? 'ok' : 'warn'}`}>
            {cas.keySet ? t('system.secrets.cas.set') : t('system.secrets.cas.notSet')}
          </span>
          <span className={`pill pill-${cas.source === 'panel' ? 'info' : 'muted'}`}>
            {sourceLabel(cas.source, locale)}
          </span>
        </div>
        <div className="input-row">
          <SecretInput
            name="cas-api-key"
            value={sysDraft.casApiKey}
            onChange={(v) => setSysField('casApiKey', v)}
            placeholder={cas.keySet ? t('system.secrets.placeholderHidden') : t('system.secrets.cas.placeholder')}
          />
        </div>
      </Field>
    </Card>
  );
}
