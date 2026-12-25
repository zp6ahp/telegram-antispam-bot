import { t as translate, DEFAULT_LOCALE } from '../../lib/i18n/client.js';

/** Валидирует поля мастера первичной настройки. */
export function validateSetupForm(/** @type {any} */ { password, confirm, setupCode, setupCodeConfigured = true, locale = DEFAULT_LOCALE }) {
  if (password.length < 8) {
    return { ok: false, error: translate(locale, 'setup.validation.shortPassword') };
  }
  if (password !== confirm) {
    return { ok: false, error: translate(locale, 'setup.validation.mismatch') };
  }
  if (!setupCodeConfigured) {
    return { ok: false, error: translate(locale, 'setup.validation.codeNotConfigured') };
  }
  if (!String(setupCode || '').trim()) {
    return { ok: false, error: translate(locale, 'setup.validation.codeRequired') };
  }
  return { ok: true, error: '' };
}

/** Формирует тело запроса POST /api/setup/init. */
export function buildSetupPayload(/** @type {any} */ { password, adminIds, botToken, setupCode }) {
  return { password, adminIds, botToken, setupCode };
}
