'use client';
import type { AsbPublicSystemInfo } from '@/types/domain.ts';
import type { AsbSetSysField, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import { Card, Field, TextArea } from '../ui';
import { useI18n } from '../i18n/I18nProvider';

export interface AccessCardProps {
  system: AsbSystemView;
  sysDraft: AsbSysDraft;
  setSysField: AsbSetSysField;
}

export default function AccessCard({ system, sysDraft, setSysField }: AccessCardProps) {
  const { t } = useI18n();
  const pwd = system.password || ({} as AsbPublicSystemInfo['password']);
  const adminCount = system.adminIds?.length || 0;
  return (
    <Card title={t('system.access.title')} subtitle={t('system.access.subtitle')}>
      <Field label={t('system.access.admins.label')} hint={t('system.access.admins.hint')}>
        <div className="status-line">
          <span className={`pill pill-${adminCount ? 'ok' : 'warn'}`}>
            {adminCount ? t('system.access.adminsCount', { n: adminCount }) : t('system.access.adminsEmpty')}
          </span>
          <span className={`pill pill-${system.adminIdsSource === 'panel' ? 'info' : 'muted'}`}>
            {system.adminIdsSource === 'panel'
              ? t('system.access.sourcePanel')
              : system.adminIdsSource === 'env'
                ? t('system.access.sourceEnv')
                : t('system.access.sourceNone')}
          </span>
        </div>
        <TextArea
          mono
          rows={3}
          value={sysDraft.adminIds}
          onChange={(v) => setSysField('adminIds', v)}
          placeholder={'123456789\n987654321'}
        />
      </Field>

      <Field label={t('system.access.password.label')} hint={t('system.access.password.hint')}>
        <div className="status-line">
          <span className={`pill pill-${pwd.panelSet || pwd.envSet ? 'ok' : 'warn'}`}>
            {pwd.panelSet
              ? t('system.access.password.panelSet')
              : pwd.envSet
                ? t('system.access.password.envSet')
                : t('system.access.password.notSet')}
          </span>
        </div>
        <div className="form-grid">
          <input
            className="input"
            type="password"
            name="new-password"
            value={sysDraft.newPassword}
            onChange={(e) => setSysField('newPassword', e.target.value)}
            placeholder={t('system.access.password.newPlaceholder')}
            autoComplete="new-password"
          />
          <input
            className="input"
            type="password"
            name="new-password-confirm"
            value={sysDraft.newPasswordConfirm}
            onChange={(e) => setSysField('newPasswordConfirm', e.target.value)}
            placeholder={t('system.access.password.confirmPlaceholder')}
            autoComplete="new-password"
          />
        </div>
      </Field>
    </Card>
  );
}
