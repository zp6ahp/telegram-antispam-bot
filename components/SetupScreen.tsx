'use client';

import SetupForm from './setup/SetupForm';
import LanguageSwitcher from './i18n/LanguageSwitcher';
import { useI18n } from './i18n/I18nProvider';

export interface SetupScreenProps {
  onDone?: (result: unknown) => void | Promise<void>;
  onSwitchToLogin: () => void;
  setupCodeConfigured?: boolean;
}

export default function SetupScreen({ onDone, onSwitchToLogin, setupCodeConfigured = true }: SetupScreenProps) {
  const { t } = useI18n();
  return (
    <main className="login-page">
      <div className="login-card login-card-wide">
        <LanguageSwitcher className="login-lang" />
        <div className="login-logo">🚀</div>
        <h1 className="login-title">{t('setup.title')}</h1>
        <p className="login-sub">{t('setup.subtitle')}</p>

        <div className="alert alert-warn">
          {setupCodeConfigured ? (
            <>
              {t('setup.warnProd.1')} <code>FIRST_RUN_PASSWORD</code> ({t('setup.warnProd.or')}{' '}
              <code>SETUP_SECRET</code>) {t('setup.warnProd.2')} <code>2468</code>.
            </>
          ) : (
            <>
              {t('setup.disabled.1')} <code>FIRST_RUN_PASSWORD</code> {t('setup.warnProd.or')}{' '}
              <code>SETUP_SECRET</code> {t('setup.disabled.2')}
            </>
          )}
        </div>

        <SetupForm setupCodeConfigured={setupCodeConfigured} onDone={onDone} />

        <div className="login-tip">
          {t('setup.already')}{' '}
          <button type="button" className="link-btn" onClick={onSwitchToLogin}>
            {t('setup.loginWithPassword')}
          </button>
        </div>

        <div className="mobile-hint">{t('mobile.hint')}</div>
      </div>
    </main>
  );
}
