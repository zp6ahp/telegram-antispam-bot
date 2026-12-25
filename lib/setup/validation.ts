import {
  getFirstRunPassword,
  isValidPassword,
  parseAdminIdsInput,
  safeEqualStr,
} from '../config.ts';
import { verifyBotToken } from '../webhook-setup.ts';

/**
 * Валидирует тело POST /api/setup/init.
 * @param {any} body
 * @returns {Promise<{ok:true, data:{password:string, adminIds:number[], botToken:string, botUsername:string, botId:number}}|{ok:false, status:number, code:string, params?:Record<string, unknown>}>}
 */
export interface SetupValidationData {
  password: string;
  adminIds: number[];
  botToken: string;
  botUsername: string;
  botId: number;
}

export type SetupValidationResult =
  | { ok: true; data: SetupValidationData }
  | { ok: false; status: number; code: string; params?: Record<string, unknown> };

export async function validateSetupInput(body: any): Promise<SetupValidationResult> {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, code: 'api.expectedJson' };
  }

  // getFirstRunPassword() вернёт '' в production без явного env-кода.
  const requiredCode = getFirstRunPassword();
  if (!requiredCode) {
    return { ok: false, status: 403, code: 'api.setup.disabled' };
  }
  const providedCode = String(body.setupCode ?? '').trim();
  if (!safeEqualStr(providedCode, requiredCode)) {
    return { ok: false, status: 403, code: 'api.setup.invalidCode' };
  }

  const password = String(body.password || '');
  if (!isValidPassword(password)) {
    return { ok: false, status: 400, code: 'api.setup.passwordShort' };
  }

  const idsCheck = parseAdminIdsInput(body.adminIds ?? '');
  if (!idsCheck.ok) return { ok: false, status: 400, code: idsCheck.code, params: idsCheck.params };

  let botToken = '';
  let botUsername = '';
  let botId = 0;
  const rawToken = String(body.botToken || '').trim();
  if (rawToken) {
    const check = await verifyBotToken(rawToken);
    if (!check.ok) return { ok: false, status: 400, code: check.code, params: check.params };
    botToken = rawToken;
    botUsername = check.username;
    botId = check.botId;
  }

  return {
    ok: true,
    data: { password, adminIds: idsCheck.ids, botToken, botUsername, botId },
  };
}
