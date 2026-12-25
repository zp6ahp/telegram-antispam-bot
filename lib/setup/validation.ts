import {
  getFirstRunPassword,
  isValidPassword,
  parseAdminIdsInput,
  safeEqualStr,
} from '../config.ts';
import { verifyBotToken } from '../webhook-setup.ts';

/** Валидирует тело POST /api/setup/init. */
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

export async function validateSetupInput(body: unknown): Promise<SetupValidationResult> {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, code: 'api.expectedJson' };
  }
  const input = body as Record<string, unknown>;

  // getFirstRunPassword() вернёт '' в production без явного env-кода.
  const requiredCode = getFirstRunPassword();
  if (!requiredCode) {
    return { ok: false, status: 403, code: 'api.setup.disabled' };
  }
  const providedCode = String(input.setupCode ?? '').trim();
  if (!safeEqualStr(providedCode, requiredCode)) {
    return { ok: false, status: 403, code: 'api.setup.invalidCode' };
  }

  const password = String(input.password || '');
  if (!isValidPassword(password)) {
    return { ok: false, status: 400, code: 'api.setup.passwordShort' };
  }

  const idsCheck = parseAdminIdsInput(input.adminIds ?? '');
  if (!idsCheck.ok) return { ok: false, status: 400, code: idsCheck.code, params: idsCheck.params };

  let botToken = '';
  let botUsername = '';
  let botId = 0;
  const rawToken = String(input.botToken || '').trim();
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
