'use client';

import LoginScreen from './LoginScreen';
import SetupScreen from './SetupScreen';
import AdminShell from './admin/AdminShell';
import useAdminApp from './admin/useAdminApp';
import { useI18n } from './i18n/I18nProvider';

export default function AdminApp() {
  const app = useAdminApp();
  const { t } = useI18n();

  if (app.phase === 'checking') {
    return (
      <div className="full-center">
        <div className="spinner" />
        <div className="full-center-text">{t('admin.checking')}</div>
      </div>
    );
  }

  if (app.phase === 'login') {
    if (app.setupRequired && !app.showLoginForm) {
      return (
        <SetupScreen
          setupCodeConfigured={app.setupCodeConfigured}
          onDone={app.handleSetupDone}
          onSwitchToLogin={() => app.setShowLoginForm(true)}
        />
      );
    }
    return <LoginScreen onLoggedIn={app.handleLoggedIn} notice={app.notices[0]} />;
  }

  return <AdminShell app={app} />;
}
