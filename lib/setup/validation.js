import {
  getFirstRunPassword,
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

  // В production код по умолчанию 2468 отключён: требуется явно задать код в env.
  const configuredCode = (
    process.env.FIRST_RUN_PASSWORD ||
    process.env.FIRST_RUN_PIN ||
    process.env.SETUP_SECRET ||
    process.env.CRON_SECRET ||
    ''
  ).trim();
  if (process.env.NODE_ENV === 'production' && !configuredCode) {
    return {
      ok: false,
      status: 403,
      error: 'Первичная настройка в production отключена: задайте FIRST_RUN_PASSWORD или SETUP_SECRET.',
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
