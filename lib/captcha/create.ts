import { tg, getChatAdminStatus } from '../telegram.ts';
import { MUTE_PERMISSIONS } from '../moderation.ts';
import { mention, fullName } from '../format.ts';
import { getPendingCaptcha, updateCaptchaMap } from './store.ts';
import { restoreAfterCaptchaSendFailure } from './restore-retry.ts';
import { buildCaptchaMessageOptions } from './keyboard.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';

const EMOJI_POOL = ['🍎', '🚀', '🐱', '⭐', '🌙', '🔥', '💎', '🍀', '🐸', '🎈', '🌵', '🍕', '⚽', '🎲'];

/** @template T @param {T[]} arr @returns {T[]} */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** @param {number} sec @returns {number} */
function clampTimeout(sec: number): number {
  const n = Math.floor(Number(sec) || 90);
  return Math.min(3600, Math.max(35, n));
}

/**
 * @param {{ api: AsbTelegramApi, chatId: any, user: AsbTelegramUser | null | undefined, settings: AsbSettings, replyTo?: any }} input
 * @returns {Promise<AsbCreateCaptchaResult>}
 */
export async function createCaptcha({
  api,
  chatId,
  user,
  settings,
  replyTo,
}: {
  api: AsbTelegramApi;
  chatId: any;
  user: AsbTelegramUser | null | undefined;
  settings: AsbSettings;
  replyTo?: any;
}): Promise<AsbCreateCaptchaResult> {
  if (!settings.captcha?.enabled) return { ok: false, skipped: 'disabled' };
  if (!user || user.is_bot) return { ok: false, skipped: 'bot' };
  const adminStatus = await getChatAdminStatus(chatId, user.id);
  if (adminStatus === 'admin') return { ok: false, skipped: 'admin' };
  if (adminStatus === 'unknown') return { ok: false, skipped: 'unknown' };

  const locale = settingsLocale(settings);
  const timeoutSec = clampTimeout(settings.captcha.timeoutSec);
  const key = String(user.id);

  // Уже активная капча — не ограничиваем пользователя повторно.
  const existing = await getPendingCaptcha(chatId, user.id);
  if (existing && !existing.expired) {
    return { ok: true, existing: true };
  }

  // Если у бота нет прав ограничивать участников — капча невозможна.
  const untilDate = Math.floor((Date.now() + timeoutSec * 1000) / 1000);
  const restrictRes = await tg(() => api.restrictChatMember(chatId, user.id, MUTE_PERMISSIONS, {
      until_date: untilDate,
      use_independent_chat_permissions: true,
    })
  );
  if (!restrictRes.ok) {
    console.warn('[captcha] restrictChatMember failed:', restrictRes.error);
    return { ok: false, error: restrictRes.error };
  }

  const mode = settings.captcha.mode === 'emoji' ? 'emoji' : 'button';
  let opts: string[] = [t(locale, 'bot.captcha.buttonText')];
  let ans = 0;
  if (mode === 'emoji') {
    const pool = shuffle(EMOJI_POOL);
    const target = pool[0];
    const distractors = pool.slice(1, 4);
    opts = shuffle([target, ...distractors]);
    ans = opts.indexOf(target);
  }

  const rec: AsbCaptchaRecord = {
    exp: Date.now() + timeoutSec * 1000,
    mode,
    opts,
    ans,
    messageId: 0,
    name: fullName(user),
    createdAt: Date.now(),
  };
  const stored = await updateCaptchaMap(chatId, (map) => {
    if (map[key] && map[key].exp > Date.now()) return { existing: true, rec: undefined };
    map[key] = rec;
    return { existing: false, rec };
  });
  if (stored.existing) {
    return { ok: true, existing: true };
  }

  const who = mention(user, locale);
  const text =
    mode === 'emoji'
      ? t(locale, 'bot.captcha.emojiText', { who, emoji: opts[ans], seconds: timeoutSec })
      : t(locale, 'bot.captcha.buttonPrompt', { who, seconds: timeoutSec });

  const options = buildCaptchaMessageOptions({ userId: user.id, opts, replyTo });

  const sendRes = await tg(() => api.sendMessage(chatId, text, options));
  if (!sendRes.ok) {
    // Не оставляем пользователя в муте, если сообщение с капчей не отправилось.
    await updateCaptchaMap(chatId, (map) => {
      if (map[key] && map[key].createdAt === rec.createdAt) delete map[key];
    });
    await restoreAfterCaptchaSendFailure({
      api,
      chatId,
      userId: user.id,
      rec,
      key,
      sendError: sendRes.error,
    });
    return { ok: false, error: sendRes.error };
  }

  const messageId = sendRes.result?.message_id;
  if (messageId) {
    await updateCaptchaMap(chatId, (map) => {
      if (map[key] && map[key].createdAt === rec.createdAt) map[key].messageId = messageId;
    });
  }
  return { ok: true, messageId };
}
