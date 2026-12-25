/* Общие строки приложения и публичной страницы правил. */
export default {
  // ===== Общее =====
  'admin.checking': { en: 'Checking access…', ru: 'Проверка доступа…', es: 'Comprobando acceso…' },
  'admin.page.title': { en: 'Control panel — AntiSpam Bot', ru: 'Панель управления — AntiSpam Bot', es: 'Panel de control — AntiSpam Bot' },
  'mobile.hint': {
    en: '📱 On a smartphone the panel can be installed as an app: in Chrome — menu ⋮ → "Install app", in Safari on iPhone — "Share" → "Add to Home Screen".',
    ru: '📱 На смартфоне панель можно установить как приложение: в Chrome — меню ⋮ → «Установить приложение», в Safari на iPhone — «Поделиться» → «На экран „Домой“».',
    es: '📱 En el móvil el panel se puede instalar como aplicación: en Chrome — menú ⋮ → «Instalar aplicación», en Safari en iPhone — «Compartir» → «Añadir a pantalla de inicio».',
  },
  'error.title': { en: 'Something went wrong', ru: 'Что-то пошло не так', es: 'Algo salió mal' },
  'error.body': {
    en: 'The panel could not render this screen. Try reloading the page; if the error repeats, check the application logs.',
    ru: 'Панель не смогла отобразить этот экран. Попробуйте перезагрузить страницу; если ошибка повторяется — проверьте логи приложения.',
    es: 'El panel no pudo mostrar esta pantalla. Intenta recargar la página; si el error se repite, revisa los registros de la aplicación.',
  },
  'error.retry': { en: 'Try again', ru: 'Попробовать снова', es: 'Reintentar' },
  'pwa.install': { en: '📲 Install app', ru: '📲 Установить приложение', es: '📲 Instalar aplicación' },
  'pwa.hide': { en: 'Hide', ru: 'Скрыть', es: 'Ocultar' },

  // ===== Страница правил =====
  'rules.page.title': { en: 'Chat rules «{title}»', ru: 'Правила чата «{title}»', es: 'Reglas del chat «{title}»' },
  'rules.page.titleFallback': { en: 'Chat rules', ru: 'Правила чата', es: 'Reglas del chat' },
  'rules.page.badge': { en: '📜 Chat rules', ru: '📜 Правила чата', es: '📜 Reglas del chat' },
  'rules.page.footer': {
    en: 'This page updates automatically when the rules are changed in the control panel.',
    ru: 'Страница обновляется автоматически при изменении правил в панели управления.',
    es: 'Esta página se actualiza automáticamente cuando se cambian las reglas en el panel de control.',
  },
};
