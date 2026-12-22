import {
  getFirstRunPassword,
  hasConfiguredFirstRunCode,
  isDefaultFirstRunCodeAllowed,
  isValidPassword,
  parseAdminIdsInput,
  safeEqualStr,
} from '../config.js';
import { verifyBotToken } from '../webhook-setup.js';

/**
 * Валидирует тело POST /api/setup/init.
 * @returns {Promise<{ok:true, data:object}|{ok:false, status:number, error:string}>}
 */
export async function validateSetupInput(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Ожидается JSON.' };
  }

  // Код по умолчанию 2468 разрешён только в dev/test или при явном ALLOW_DEFAULT_FIRST_RUN_CODE=1.
  if (!hasConfiguredFirstRunCode() && !isDefaultFirstRunCodeAllowed()) {
    return {
      ok: false,
      status: 403,
      error: 'Первичная настройка отключена: задайте FIRST_RUN_PASSWORD или SETUP_SECRET.',
    };
  }
  // Код первого входа: по умолчанию 2468 (FIRST_RUN_PASSWORD → SETUP_SECRET/CRON_SECRET → 2468).
  const requiredCode = getFirstRunPassword();
  const providedCode = String(body.setupCode ?? '').trim();
  if (!safeEqualStr(providedCode, requiredCode)) {
    return { ok: false, status: 403, error: 'Неверный код первого входа.' };
  }

  const password = String(body.password || '');
  if (!isValidPassword(password)) {
    return { ok: false, status: 400, error: 'Пароль должен быть не короче 8 символов.' };
  }

  const idsCheck = parseAdminIdsInput(body.adminIds ?? '');
  if (!idsCheck.ok) return { ok: false, status: 400, error: idsCheck.error };

  let botToken = '';
  let botUsername = '';
  let botId = 0;
  const rawToken = String(body.botToken || '').trim();
  if (rawToken) {
    const check = await verifyBotToken(rawToken);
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
