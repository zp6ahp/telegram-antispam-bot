import { getConfig } from './runtime-config.js';
import { getJSON, setJSON, kvDel } from './store.js';
import { getSettings } from './settings-store.js';
import { bumpStats } from './chatdata.js';
import { tg, isChatAdmin } from './telegram.js';
import {
  MUTE_PERMISSIONS,
  restorePermissions,
  executePunishment,
  logEvent,
} from './moderation.js';
import { escapeHtml, mention, fullName } from './format.js';
import { startTrustForNewMember } from './sandbox.js';

const CAPTCHA_KEY = (chatId) => `captchas:${chatId}`;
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

async function getCaptchaMap(chatId) {
  const raw = await getJSON(CAPTCHA_KEY(chatId), null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

async function setCaptchaMap(chatId, map) {
  if (!Object.keys(map).length) {
    await kvDel(CAPTCHA_KEY(chatId));
  } else {
    await setJSON(CAPTCHA_KEY(chatId), map);
  }
}

export async function getPendingCaptcha(chatId, userId) {
  const map = await getCaptchaMap(chatId);
  const rec = map[String(userId)];
  if (!rec) return null;
  return { ...rec, expired: rec.exp <= Date.now() };
}

export async function hasPendingCaptcha(chatId, userId) {
  const rec = await getPendingCaptcha(chatId, userId);
  return Boolean(rec && !rec.expired);
}

/** Отправляет приветствие нового участника. */
export async function sendWelcome({ api, chat, chatId, user, settings, replyTo }) {
  if (!settings.welcome?.enabled) return null;
  const template = String(settings.welcome.text || '');
  if (!template.trim()) return null;

  const { appUrl } = await getConfig();
  const rulesUrl = `${appUrl}/rules/${chatId}`;
  const rulesText = settings.rules?.text || '';

  const text = template
    .replaceAll('{name}', mention(user))
    .replaceAll('{chat}', escapeHtml(chat?.title || 'чат'))
    .replaceAll('{rules_url}', rulesUrl)
    .replaceAll('{rules}', escapeHtml(rulesText));

  const options = {
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
  };
  if (replyTo) {
    options.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  }
  if (appUrl) {
    options.reply_markup = {
      inline_keyboard: [[{ text: '📜 Правила чата', url: rulesUrl }]],
    };
  }

  const res = await tg(api.sendMessage(chatId, text, options));
  if (!res.ok) console.warn('[welcome]', chatId, res.error);
  return res.ok ? res.result : null;
}

/**
 * Создаёт капчу для нового участника: ограничивает его до прохождения проверки.
 * @returns {Promise<{ok:boolean, skipped?:string, error?:string}>}
 */
export async function createCaptcha({ api, chatId, chatTitle, user, settings, replyTo }) {
  if (!settings.captcha?.enabled) return { ok: false, skipped: 'disabled' };
  if (!user || user.is_bot) return { ok: false, skipped: 'bot' };
  if (await isChatAdmin(chatId, user.id)) return { ok: false, skipped: 'admin' };

  const timeoutSec = clampTimeout(settings.captcha.timeoutSec);

  // Если у бота нет прав ограничивать участников — капча невозможна.
  const untilDate = Math.floor((Date.now() + timeoutSec * 1000) / 1000);
  const restrictRes = await tg(
    api.restrictChatMember(chatId, user.id, MUTE_PERMISSIONS, {
      until_date: untilDate,
      use_independent_chat_permissions: true,
    })
  );
  if (!restrictRes.ok) {
    console.warn('[captcha] restrictChatMember failed:', restrictRes.error);
    return { ok: false, error: restrictRes.error };
  }

  const map = await getCaptchaMap(chatId);
  const key = String(user.id);
  if (map[key] && map[key].exp > Date.now()) {
    return { ok: true, existing: true };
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
  map[key] = rec;
  await setCaptchaMap(chatId, map);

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

  const sendRes = await tg(api.sendMessage(chatId, text, options));
  if (!sendRes.ok) {
    // Не оставляем пользователя в муте, если сообщение с капчей не отправилось.
    delete map[key];
    await setCaptchaMap(chatId, map);
    await restorePermissions(api, chatId, user.id);
    console.warn('[captcha] sendMessage failed:', sendRes.error);
    return { ok: false, error: sendRes.error };
  }

  const fresh = await getCaptchaMap(chatId);
  if (fresh[key]) {
    fresh[key].messageId = sendRes.result.message_id;
    await setCaptchaMap(chatId, fresh);
  }
  return { ok: true, messageId: sendRes.result.message_id };
}

/**
 * Обрабатывает нажатие на кнопку капчи.
 * Возвращает ответ для answerCallbackQuery.
 */
export async function handleCaptchaCallback({ api, chatId, chatTitle, user, data }) {
  const parts = String(data || '').split(':');
  const ownerId = Number(parts[1]);
  const idx = Number(parts[2]);

  if (!Number.isFinite(ownerId) || !Number.isFinite(idx)) {
    return { answer: 'Некорректная кнопка.', alert: false };
  }
  if (Number(user.id) !== ownerId) {
    return { answer: 'Это чужая капча. Пройдите свою проверку.', alert: false };
  }

  const map = await getCaptchaMap(chatId);
  const key = String(ownerId);
  const rec = map[key];
  if (!rec) {
    return { answer: 'Капча уже неактивна.', alert: false };
  }
  if (rec.exp <= Date.now()) {
    return { answer: 'Время вышло.', alert: true, expired: true };
  }
  if (!Array.isArray(rec.opts) || rec.opts[idx] === undefined) {
    return { answer: 'Неверная кнопка.', alert: false };
  }
  if (idx !== rec.ans) {
    return { answer: '❌ Неверно, попробуйте ещё раз.', alert: true };
  }

  delete map[key];
  await setCaptchaMap(chatId, map);

  const restore = await restorePermissions(api, chatId, user.id);
  if (rec.messageId) {
    await tg(api.deleteMessage(chatId, rec.messageId));
  }

  await bumpStats(chatId, { captchaPass: 1 });
  const settings = await getSettings(chatId);
  if (settings.sandbox?.enabled) {
    try {
      await startTrustForNewMember(chatId, user, settings);
    } catch (error) {
      console.warn('[sandbox] start trust failed:', error?.message || error);
    }
  }
  await logEvent({
    api,
    chatId,
    chatTitle,
    settings,
    entry: {
      type: 'captcha_pass',
      userId: user.id,
      userName: fullName(user),
      by: 'Капча',
      ...(restore.ok ? {} : { error: restore.error }),
    },
  });

  return { answer: '✅ Проверка пройдена! Приятного общения.', alert: false, passed: true };
}

/**
 * Завершает просроченные капчи: кикает/банит (или просто размучивает) тех,
 * кто не прошёл проверку. Вызывается лениво при каждом обновлении и из /api/cron.
 */
export async function processExpiredCaptchas({ api, chatId, chatTitle, settings }) {
  const initial = await getCaptchaMap(chatId);
  const now = Date.now();
  const expiredIds = Object.keys(initial).filter((id) => initial[id] && initial[id].exp <= now);
  if (!expiredIds.length) return 0;

  let processed = 0;
  for (const uid of expiredIds) {
    const fresh = await getCaptchaMap(chatId);
    const rec = fresh[uid];
    if (!rec || rec.exp > Date.now()) continue;
    delete fresh[uid];
    await setCaptchaMap(chatId, fresh);

    const userId = Number(uid);
    const failAction = settings?.captcha?.failAction || 'kick';
    let res = { ok: true };
    if (failAction === 'none') {
      res = await restorePermissions(api, chatId, userId);
    } else {
      res = await executePunishment(api, chatId, userId, failAction);
      if (res.ok) await bumpStats(chatId, { punishments: 1 });
    }
    await bumpStats(chatId, { captchaFail: 1 });
    if (rec.messageId) await tg(api.deleteMessage(chatId, rec.messageId));

    const freshSettings = (await getSettings(chatId)) || settings;
    await logEvent({
      api,
      chatId,
      chatTitle,
      settings: freshSettings,
      entry: {
        type: 'captcha_fail',
        userId,
        userName: rec.name || `ID ${userId}`,
        reason: failAction === 'none' ? 'Не прошёл капчу (ограничения сняты)' : 'Не прошёл проверку капчей',
        ...(res?.ok === false ? { error: res.error } : {}),
      },
    });
    processed++;
  }
  return processed;
}
