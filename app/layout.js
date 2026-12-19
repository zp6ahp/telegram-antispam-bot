import Script from 'next/script';
import './globals.css';

export const metadata = {
  title: 'AntiSpam Bot — панель управления',
  description:
    'Веб-панель Telegram-бота-антиспама: фильтры ссылок и стоп-слов, антифлуд, капча для новичков, предупреждения и журнал действий.',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#070b14',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}
