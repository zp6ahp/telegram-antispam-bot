import Script from 'next/script';
import PwaRegister from '@/components/PwaRegister';
import I18nProvider from '@/components/i18n/I18nProvider';
import './styles/base.css';
import './styles/layout.css';
import './styles/buttons.css';
import './styles/forms.css';
import './styles/toggles.css';
import './styles/login.css';
import './styles/pwa.css';
import './styles/sidebar.css';
import './styles/topbar.css';
import './styles/navigation.css';
import './styles/ads.css';
import './styles/format-toolbar.css';
import './styles/settings.css';
import './styles/system.css';
import './styles/cards.css';
import './styles/logs.css';
import './styles/feedback.css';
import './styles/rules.css';
import './styles/responsive.css';

export const metadata = {
  title: 'AntiSpam Bot — control panel',
  description:
    'Web control panel for a Telegram anti-spam bot: link and stop-word filters, anti-flood, newbie captcha, warnings, and action logs.',
  applicationName: 'AntiSpam Bot',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'AntiSpam Bot',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: { telephone: false },
  other: { 'apple-mobile-web-app-capable': 'yes' },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#070b14',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <I18nProvider>{children}</I18nProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
