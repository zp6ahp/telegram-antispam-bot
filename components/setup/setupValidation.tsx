import { t as translate, DEFAULT_LOCALE } from '../../lib/i18n/client.ts';

export interface SetupValidationInput {
  password: string;
  confirm: string;
  setupCode: string;
  setupCodeConfigured?: boolean;
  locale?: string;
}

export type SetupValidationResult = { ok: true; error: string } | { ok: false; error: string };

/** Валидирует поля мастера первичной настройки. */
export function validateSetupForm({
  password,
  confirm,
  setupCode,
  setupCodeConfigured = true,
  locale = DEFAULT_LOCALE,
}: SetupValidationInput): SetupValidationResult {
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

export interface SetupPayloadInput {
  password: string;
  adminIds: string;
  botToken: string;
  setupCode: string;
}

/** Формирует тело запроса POST /api/setup/init. */
export function buildSetupPayload({ password, adminIds, botToken, setupCode }: SetupPayloadInput) {
  return { password, adminIds, botToken, setupCode };
}
