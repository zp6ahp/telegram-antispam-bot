import type { AsbBotContext, AsbSettings } from '@/types/domain.ts';
import { getSettings } from '../../settings-store.ts';
import { DEFAULT_LOCALE, resolveLocale, resolveTelegramLocale } from '../../i18n/index.ts';

/**
 * Язык из настроек чата (en по умолчанию).
 * @param {AsbSettings | null | undefined} settings
 * @returns {string}
 */
export function settingsLocale(settings: AsbSettings | null | undefined): string {
  return resolveLocale(settings?.language);
}

/**
 * Язык личного чата по language_code пользователя Telegram.
 * @param {AsbBotContext | null | undefined} ctx
 * @returns {string}
 */
export function userLocale(ctx: AsbBotContext | null | undefined): string {
  return resolveTelegramLocale(ctx?.from?.language_code);
}

/**
 * Синхронная локаль: для лички — язык пользователя, для группы — язык настроек.
 * @param {AsbBotContext | null | undefined} ctx
 * @param {AsbSettings | null | undefined} [settings]
 * @returns {string}
 */
export function ctxLocale(ctx: AsbBotContext | null | undefined, settings: AsbSettings | null | undefined): string {
  if (ctx?.chat?.type === 'private') return userLocale(ctx);
  return settings ? settingsLocale(settings) : DEFAULT_LOCALE;
}

/**
 * Асинхронная локаль с чтением настроек чата (для команд и проверок прав).
 * @param {AsbBotContext | null | undefined} ctx
 * @returns {Promise<string>}
 */
export async function resolveCtxLocale(ctx: AsbBotContext | null | undefined): Promise<string> {
  if (!ctx?.chat) return DEFAULT_LOCALE;
  if (ctx.chat.type === 'private') return userLocale(ctx);
  try {
    return settingsLocale(await getSettings(ctx.chat.id));
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Возвращает локаль и настройки чата за одно чтение (для команд и проверок прав).
 * @param {AsbBotContext | null | undefined} ctx
 * @returns {Promise<{ locale: string, settings: AsbSettings | null }>}
 */
export async function resolveCtxState(
  ctx: AsbBotContext | null | undefined
): Promise<{ locale: string; settings: AsbSettings | null }> {
  if (!ctx?.chat) return { locale: DEFAULT_LOCALE, settings: null };
  if (ctx.chat.type === 'private') return { locale: userLocale(ctx), settings: null };
  try {
    const settings = await getSettings(ctx.chat.id);
    return { locale: settingsLocale(settings), settings };
  } catch {
    return { locale: DEFAULT_LOCALE, settings: null };
  }
}
