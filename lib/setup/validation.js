import {
  getFirstRunPassword,
  isValidPassword,
  parseAdminIdsInput,
  safeEqualStr,
} from '../config.js';
import { verifyBotToken } from '../webhook-setup.js';
import { t, DEFAULT_LOCALE} from '../i18n/index.js';

/**
 * Валидирует тело POST /api/setup/init.
 * @returns {Promise<{ok:true, data:object}|{ok:false, status:number, error:string}>}
 */
export async function validateSetupInput(body, locale = DEFAULT_LOCALE) {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: t(locale, 'api.expectedJson') };
  }

  // getFirstRunPassword() вернёт '' в production без явного env-кода.
  const requiredCode = getFirstRunPassword();
  if (!requiredCode) {
    return { ok: false, status: 403, error: t(locale, 'api.setup.disabled') };
  }
  const providedCode = String(body.setupCode ?? '').trim();
  if (!safeEqualStr(providedCode, requiredCode)) {
    return { ok: false, status: 403, error: t(locale, 'api.setup.invalidCode') };
  }

  const password = String(body.password || '');
  if (!isValidPassword(password)) {
    return { ok: false, status: 400, error: t(locale, 'api.setup.passwordShort') };
  }

  const idsCheck = parseAdminIdsInput(body.adminIds ?? '', locale);
  if (!idsCheck.ok) return { ok: false, status: 400, error: idsCheck.error };

  let botToken = '';
  let botUsername = '';
  let botId = 0;
  const rawToken = String(body.botToken || '').trim();
  if (rawToken) {
    const check = await verifyBotToken(rawToken, locale);
    if (!check.ok) return { ok: false, status: 400, error: check.error };
    botToken = rawToken;
    botUsername = check.username;
    botId = check.botId;
  }

  return {
    ok: true,
    data: { password, adminIds: idsCheck.ids, botToken, botUsername, botId },
  };
}
