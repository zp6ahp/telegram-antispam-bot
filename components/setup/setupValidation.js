/** Валидирует поля мастера первичной настройки. */
export function validateSetupForm({ password, confirm, setupCode, setupCodeConfigured = true }) {
  if (password.length < 8) {
    return { ok: false, error: 'Пароль должен быть не короче 8 символов.' };
  }
  if (password !== confirm) {
    return { ok: false, error: 'Пароли не совпадают.' };
  }
  if (!setupCodeConfigured) {
    return { ok: false, error: 'Код первого входа не настроен в окружении.' };
  }
  if (!String(setupCode || '').trim()) {
    return { ok: false, error: 'Введите код первого входа.' };
  }
  return { ok: true, error: '' };
}

/** Формирует тело запроса POST /api/setup/init. */
export function buildSetupPayload({ password, adminIds, botToken, setupCode }) {
  return { password, adminIds, botToken, setupCode };
}
