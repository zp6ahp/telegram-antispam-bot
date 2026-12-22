import { tg, getChatAdminStatus } from '../telegram.js';
import { MUTE_PERMISSIONS, restorePermissions } from '../moderation.js';
import { mention, fullName } from '../format.js';
import { getPendingCaptcha, updateCaptchaMap } from './store.js';

const EMOJI_POOL = ['🍎', '🚀', '🐱', '⭐', '🌙', '🔥', '💎', '🍀', '🐸', '🎈', '🌵', '🍕', '⚽', '🎲'];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function clampTimeout(sec) {
  const n = Math.floor(Number(sec) || 90);
  return Math.min(3600, Math.max(35, n));
}

export async function createCaptcha({ api, chatId, user, settings, replyTo }) {
  if (!settings.captcha?.enabled) return { ok: false, skipped: 'disabled' };
  if (!user || user.is_bot) return { ok: false, skipped: 'bot' };
  const adminStatus = await getChatAdminStatus(chatId, user.id);
  if (adminStatus === 'admin') return { ok: false, skipped: 'admin' };
  if (adminStatus === 'unknown') return { ok: false, skipped: 'unknown' };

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
  let opts = ['✅ Я не робот'];
  let ans = 0;
  if (mode === 'emoji') {
    const pool = shuffle(EMOJI_POOL);
    const target = pool[0];
    const distractors = pool.slice(1, 4);
    opts = shuffle([target, ...distractors]);
    ans = opts.indexOf(target);
  }

  const rec = {
    exp: Date.now() + timeoutSec * 1000,
    mode,
    opts,
    ans,
    messageId: 0,
    name: fullName(user),
    createdAt: Date.now(),
  };
  const stored = await updateCaptchaMap(chatId, (map) => {
    if (map[key] && map[key].exp > Date.now()) return { existing: true };
    map[key] = rec;
    return { rec };
  });
  if (stored.existing) {
    return { ok: true, existing: true };
  }

  const text =
    mode === 'emoji'
      ? `🛡️ ${mention(user)}, подтвердите, что вы человек.\n\nНажмите на <b>${opts[ans]}</b> в течение ${timeoutSec} сек.`
      : `🛡️ ${mention(user)}, чтобы писать в чат, подтвердите, что вы не робот.\n\nНажмите кнопку ниже в течение ${timeoutSec} сек.`;

  const options = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: [
        opts.map((label, i) => ({
          text: label,
          callback_data: `cap:${user.id}:${i}`,
        })),
      ],
    },
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }

  const sendRes = await tg(() => api.sendMessage(chatId, text, options));
  if (!sendRes.ok) {
    // Не оставляем пользователя в муте, если сообщение с капчей не отправилось.
    await updateCaptchaMap(chatId, (map) => {
      if (map[key] && map[key].createdAt === rec.createdAt) delete map[key];
    });
    let restoreRes = { ok: false, error: 'restore не выполнен' };
    try {
      restoreRes = await restorePermissions(api, chatId, user.id);
    } catch (error) {
      restoreRes = { ok: false, error: String(error?.message || error) };
    }
    console.warn('[captcha] sendMessage failed:', sendRes.error);
    if (!restoreRes?.ok) {
      // Снять ограничения сразу не удалось — сохраняем задачу restoreOnly для cron/ленивой очистки.
      console.error(
        '[captcha] restore after send failure failed:',
        chatId,
        user.id,
        restoreRes?.error || 'unknown'
      );
      try {
        await updateCaptchaMap(chatId, (map) => {
          if (!map[key]) {
            map[key] = {
              ...rec,
              exp: Date.now() - 1,
              retryAfter: 0,
              attempts: 0,
              restoreOnly: true,
              messageId: 0,
            };
          }
        });
      } catch (error) {
        console.warn('[captcha] save restore retry failed:', chatId, user.id, error?.message || error);
      }
    }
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
