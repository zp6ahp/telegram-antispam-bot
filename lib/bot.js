import { Bot } from 'grammy';
import { getConfig } from './runtime-config.js';
import { getJSON, setJSON, kvSetNX } from './store.js';
import { getAccessibleChats } from './auth.js';
import { getSettings, saveSettings } from './settings-store.js';
import {
  getWarns,
  saveWarns,
  clearWarns,
  saveChatInfo,
  markChatInactive,
  bumpStats,
  migrateChatData,
} from './chatdata.js';
import { getApi, tg, isGlobalAdmin, isChatAdmin, isExempt, sendHtml } from './telegram.js';
import {
  runFilters,
  applyViolation,
  executePunishment,
  restorePermissions,
  warnUser,
  buildWarnNotice,
  logEvent,
} from './moderation.js';
import {
  handleCaptchaCallback,
  processExpiredCaptchas,
  getPendingCaptcha,
  sendWelcome,
  createCaptcha,
} from './captcha.js';
import {
  escapeHtml,
  mention,
  fullName,
  parseDuration,
  formatDuration,
  formatDateTime,
  truncate,
} from './format.js';
import { checkSpamDb } from './spamdb.js';
import {
  getTrust,
  saveTrust,
  startTrustForNewMember,
  analyzeSandboxMessage,
  analyzeBio,
} from './sandbox.js';

const g = globalThis;

const HELP_TEXT = `🛡️ <b>Антиспам-бот</b> — помогает поддерживать порядок в чате.

<b>Команды для всех:</b>
/rules — правила чата
/report — пожаловаться на сообщение (ответом на него)
/warns — предупреждения пользователя
/id — ID чата и пользователя

<b>Команды для администраторов чата:</b>
/ban, /unban, /kick — бан, разбан, исключение
/mute [время] — мут (например <code>10m</code>, <code>2h</code>, <code>1d</code>)
/unmute — снять мут
/warn [причина], /unwarn, /resetwarns — предупреждения
/purge — удалить сообщения от указанного до команды (до 100 шт.)
/del — удалить сообщение (ответом)
/pin, /unpin — закрепить / открепить
/setrules &lt;текст&gt; — задать правила чата
/settings — открыть панель настроек

<b>Владельцу бота:</b>
/admin — веб-панель управления (в личном чате с ботом)`;

// ---------- helpers ----------

function splitTokens(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function moderatorName(user) {
  const name = fullName(user);
  return user?.username ? `${name} (@${user.username})` : name;
}

async function replyHtml(ctx, html, extra = {}) {
  try {
    return await ctx.api.sendMessage(ctx.chat.id, html, {
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
      reply_parameters: { message_id: ctx.msg.message_id, allow_sending_without_reply: true },
      ...extra,
    });
  } catch (error) {
    console.warn('[reply]', error?.description || error?.message);
    return null;
  }
}

async function ensureAdmin(ctx) {
  if (!ctx.chat) return false;
  if (ctx.chat.type === 'private') {
    try {
      await ctx.reply('ℹ️ Эта команда работает в групповых чатах.');
    } catch {
      /* ignore */
    }
    return false;
  }
  if (await isChatAdmin(ctx.chat.id, ctx.from.id)) return true;
  await replyHtml(ctx, '⛔ Эта команда доступна только администраторам чата.');
  return false;
}

function stripTargetToken(argsText, user) {
  const tokens = splitTokens(argsText);
  if (!tokens.length) return '';
  const first = tokens[0].toLowerCase();
  if (user?.username && first === `@${String(user.username).toLowerCase()}`) {
    return tokens.slice(1).join(' ');
  }
  return tokens.slice(1).join(' ');
}

/**
 * Определяет пользователя-цель команды: из ответа (reply), из text_mention
 * или по числовому ID в начале текста.
 * @returns {{user: object, reasonText: string}|null}
 */
function resolveTarget(ctx, argsText = '') {
  const msg = ctx.msg || ctx.message || {};
  const replied = msg.reply_to_message;
  if (replied?.from) {
    if (replied.from.is_bot) return null;
    return { user: replied.from, reasonText: String(argsText || '').trim(), fromReply: true };
  }
  const entities = msg.entities || [];
  for (const entity of entities) {
    if (entity.type === 'text_mention' && entity.user && !entity.user.is_bot) {
      return {
        user: entity.user,
        reasonText: stripTargetToken(argsText, entity.user),
        fromReply: false,
      };
    }
  }
  const tokens = splitTokens(argsText);
  if (tokens.length) {
    const m = tokens[0].match(/^(?:id)?(\d{4,})$/i);
    if (m) {
      const id = Number(m[1]);
      return {
        user: { id, first_name: `ID ${id}` },
        reasonText: tokens.slice(1).join(' '),
        fromReply: false,
        numeric: true,
      };
    }
  }
  return null;
}

/** Для /mute: вытаскивает длительность из начала текста команды. */
function parseLeadingDuration(ctx, raw) {
  const tokens = splitTokens(raw);
  if (!tokens.length) return { durationMs: null, rest: String(raw || '').trim() };
  const first = tokens[0];
  const hasUnit = /[a-zа-яё]/i.test(first);
  const isReply = Boolean((ctx.msg || ctx.message)?.reply_to_message);
  const nextLooksLikeTarget =
    tokens.length >= 2 && (/^(?:id)?\d{4,}$/i.test(tokens[1]) || tokens[1].startsWith('@'));
  const ms = parseDuration(first);
  if (ms && (hasUnit || isReply || nextLooksLikeTarget)) {
    return { durationMs: ms, rest: tokens.slice(1).join(' ') };
  }
  return { durationMs: null, rest: String(raw || '').trim() };
}

async function logManual(ctx, type, user, reason, extra = {}) {
  const chatId = ctx.chat.id;
  const settings = await getSettings(chatId);
  return logEvent({
    api: ctx.api,
    chatId,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: {
      type,
      ...(user ? { userId: user.id, userName: fullName(user) } : {}),
      reason,
      by: moderatorName(ctx.from),
      ...extra,
    },
  });
}

async function openChatPanel(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Веб-панель недоступна: не задана переменная окружения <code>APP_URL</code>.'
    );
  }
  const username = ctx.me?.username;
  if (!username) {
    return replyHtml(ctx, '⚠️ Не удалось определить username бота. Попробуйте позже.');
  }
  const startUrl = `https://t.me/${username}?start=admin`;
  await replyHtml(
    ctx,
    '⚙️ Настройки чата открываются в веб-панели.\n\nНажмите кнопку ниже — откроется личный чат с ботом. Отправьте /admin и нажмите «Открыть панель».',
    { reply_markup: { inline_keyboard: [[{ text: '⚙️ Открыть панель настроек', url: startUrl }]] } }
  );
}

async function openAdminPanelPrivate(ctx) {
  const { appUrl } = await getConfig();
  if (!appUrl) {
    return replyHtml(
      ctx,
      '⚠️ Не задана переменная окружения <code>APP_URL</code> — веб-панель недоступна.'
    );
  }
  const global = await isGlobalAdmin(ctx.from.id);
  if (!global) {
    let accessible = [];
    try {
      accessible = await getAccessibleChats({ uid: ctx.from.id, global: false });
    } catch {
      accessible = [];
    }
    if (!accessible.length) {
      return replyHtml(
        ctx,
        `⛔ У вас нет прав администратора ни в одном чате с ботом.\nВаш ID: <code>${ctx.from.id}</code>\nЕсли вы владелец бота — добавьте этот ID в переменную <code>ADMIN_IDS</code>.`
      );
    }
  }
  const url = `${appUrl}/admin`;
  const keyboard = [[{ text: '🛡️ Открыть панель', web_app: { url } }]];
  if (global) keyboard.push([{ text: '🌐 Открыть в браузере', url }]);
  await replyHtml(
    ctx,
    '🛡️ <b>Панель управления антиспам-ботом</b>\n\nНажмите кнопку — панель откроется прямо в Telegram и автоматически войдёт под вашим аккаунтом.',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

// ---------- commands ----------

function registerCommands(bot) {
  const sendHelp = async (ctx) => {
    const isPrivate = ctx.chat?.type === 'private';
    if (isPrivate && String(ctx.match || '').trim() === 'admin') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    let text = HELP_TEXT;
    if (isPrivate) {
      text += `\n\n👤 Ваш ID: <code>${ctx.from.id}</code>`;
      text += (await isGlobalAdmin(ctx.from.id))
        ? '\n🛡️ Вы администратор бота — откройте панель командой /admin.'
        : '\n🛡️ Если вы администратор чата с ботом — откройте панель командой /admin.';
    }
    await replyHtml(ctx, text);
  };
  bot.command('start', sendHelp);
  bot.command('help', sendHelp);

  bot.command('admin', async (ctx) => {
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });

  bot.command('settings', async (ctx) => {
    if (ctx.chat?.type === 'private') {
      await openAdminPanelPrivate(ctx);
      return;
    }
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });
  bot.command('panel', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    await openChatPanel(ctx);
  });

  bot.command('id', async (ctx) => {
    const lines = [
      `🆔 ID этого чата: <code>${ctx.chat.id}</code>`,
      `👤 Ваш ID: <code>${ctx.from.id}</code>`,
    ];
    const replied = ctx.msg?.reply_to_message?.from;
    if (replied) {
      lines.push(
        `👤 ID пользователя в ответе: <code>${replied.id}</code>${
          replied.username ? ` (@${escapeHtml(replied.username)})` : ''
        }`
      );
    }
    await replyHtml(ctx, lines.join('\n'));
  });

  bot.command('rules', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const settings = await getSettings(ctx.chat.id);
    const text = (settings.rules.text || '').trim();
    if (!text) {
      await replyHtml(ctx, '📜 Правила чата пока не заданы.');
      return;
    }
    const { appUrl } = await getConfig();
    const extra = {};
    if (appUrl) {
      extra.reply_markup = {
        inline_keyboard: [[{ text: '📜 Открыть страницу правил', url: `${appUrl}/rules/${ctx.chat.id}` }]],
      };
    }
    await replyHtml(ctx, `📜 <b>Правила чата</b>\n\n${escapeHtml(text)}`, extra);
  });

  bot.command('setrules', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const text = String(ctx.match || '').trim();
    if (!text) {
      await replyHtml(
        ctx,
        '✏️ Напишите текст правил после команды:\n<code>/setrules 1. Будьте вежливы...</code>\n\nТакже правила можно изменить в веб-панели (/settings).'
      );
      return;
    }
    await saveSettings(ctx.chat.id, { rules: { text } });
    await replyHtml(ctx, '✅ Правила чата обновлены.');
    await logManual(ctx, 'settings', null, 'Обновлены правила чата');
  });

  bot.command('report', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') {
      await replyHtml(ctx, 'ℹ️ Команда работает в групповых чатах ответом на сообщение.');
      return;
    }
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте командой /report на сообщение, на которое хотите пожаловаться.');
      return;
    }
    const cdKey = `reportcd:${ctx.chat.id}:${ctx.from.id}`;
    if (await getJSON(cdKey, null)) {
      await replyHtml(ctx, '⏳ Подождите немного перед следующей жалобой.');
      return;
    }
    await setJSON(cdKey, 1, 30);

    const reasonText = String(ctx.match || '').trim() || 'Без описания';
    const reportedUser = replied.from && !replied.from.is_bot ? replied.from : null;
    const mediaLabel = replied.sticker
      ? '[стикер]'
      : replied.photo
        ? '[фото]'
        : replied.video
          ? '[видео]'
          : replied.document
            ? '[документ]'
            : replied.voice
              ? '[голосовое]'
              : '[сообщение]';
    const snippet = truncate(replied.text || replied.caption || mediaLabel, 200);
    const settings = await getSettings(ctx.chat.id);
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
      entry: {
        type: 'report',
        ...(reportedUser ? { userId: reportedUser.id, userName: fullName(reportedUser) } : {}),
        reason: truncate(reasonText, 300),
        snippet,
        by: moderatorName(ctx.from),
      },
    });
    await replyHtml(ctx, '✅ Жалоба отправлена администраторам. Спасибо!');
  });

  bot.command('warns', async (ctx) => {
    if (!ctx.chat || ctx.chat.type === 'private') return;
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    const user = target ? target.user : !raw ? ctx.from : null;
    if (!user) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/warns 123456789</code>');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, user.id, settings.warnings.expireDays);
    const who = mention(user);
    if (!warns.length) {
      await replyHtml(ctx, `✅ У ${who} нет активных предупреждений.`);
      return;
    }
    const lines = warns.map(
      (w, i) =>
        `${i + 1}. <b>${formatDateTime(w.at)}</b> — ${escapeHtml(truncate(w.reason || 'Нарушение правил', 200))}`
    );
    await replyHtml(
      ctx,
      `⚠️ <b>Предупреждения ${who}:</b> ${warns.length}/${settings.warnings.max}\n\n${lines.join('\n')}`
    );
  });

  bot.command('warn', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const raw = String(ctx.match || '').trim();
    const target = resolveTarget(ctx, raw);
    if (!target) {
      await replyHtml(
        ctx,
        'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/warn 123456789 причина</code>'
      );
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, '🙃 Нельзя выдать предупреждение самому себе.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const reason = target.reasonText || 'Нарушение правил чата';
    const w = await warnUser({
      api: ctx.api,
      chatId: ctx.chat.id,
      settings,
      user: target.user,
      reason,
      by: moderatorName(ctx.from),
    });
    await replyHtml(ctx, buildWarnNotice(target.user, reason, w));
    await logEvent({
      api: ctx.api,
      chatId: ctx.chat.id,
      chatTitle: ctx.chat.title || '',
      settings,
      entry: {
        type: w.punished ? 'warn_max' : 'warn',
        userId: target.user.id,
        userName: fullName(target.user),
        reason,
        count: w.count,
        max: w.max,
        by: moderatorName(ctx.from),
        ...(w.punished && w.punishment === 'mute' ? { minutes: w.muteMinutes } : {}),
        ...(w.error ? { error: w.error } : {}),
      },
    });
  });

  bot.command('unwarn', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, `ℹ️ У ${mention(target.user)} нет активных предупреждений.`);
      return;
    }
    warns.pop();
    await saveWarns(ctx.chat.id, target.user.id, warns, settings.warnings.expireDays);
    await replyHtml(
      ctx,
      `✅ Снято последнее предупреждение с ${mention(target.user)}. Осталось: ${warns.length}/${settings.warnings.max}.`
    );
  });

  bot.command('resetwarns', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const settings = await getSettings(ctx.chat.id);
    const warns = await getWarns(ctx.chat.id, target.user.id, settings.warnings.expireDays);
    if (!warns.length) {
      await replyHtml(ctx, `ℹ️ У ${mention(target.user)} нет предупреждений.`);
      return;
    }
    await clearWarns(ctx.chat.id, target.user.id);
    await replyHtml(ctx, `✅ Все предупреждения сняты с ${mention(target.user)}.`);
  });

  bot.command('ban', (ctx) => handleManualPunish(ctx, 'ban'));
  bot.command('kick', (ctx) => handleManualPunish(ctx, 'kick'));
  bot.command('unban', (ctx) => handleManualPunish(ctx, 'unban'));

  bot.command('mute', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const raw = String(ctx.match || '').trim();
    const { durationMs, rest } = parseLeadingDuration(ctx, raw);
    const target = resolveTarget(ctx, rest);
    if (!target) {
      await replyHtml(
        ctx,
        'ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/mute 10m</code> (в ответ) или <code>/mute 10m 123456789</code>'
      );
      return;
    }
    if (target.user.id === ctx.from.id) {
      await replyHtml(ctx, '🙃 Нельзя замутить самого себя.');
      return;
    }
    const minutes = durationMs ? Math.max(1, Math.ceil(durationMs / 60000)) : 60;
    const res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, 'mute', minutes);
    const who = mention(target.user);
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось замутить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await bumpStats(ctx.chat.id, { punishments: 1 });
    await replyHtml(
      ctx,
      `🔇 ${who} переведён(а) в мут на ${formatDuration(minutes * 60000)}.${
        target.reasonText ? `\nПричина: ${escapeHtml(truncate(target.reasonText, 300))}` : ''
      }`
    );
    await logManual(ctx, 'mute', target.user, target.reasonText || 'Ручной мут', { minutes });
  });

  bot.command('unmute', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const target = resolveTarget(ctx, String(ctx.match || '').trim());
    if (!target) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение пользователя или укажите его ID.');
      return;
    }
    const res = await restorePermissions(ctx.api, ctx.chat.id, target.user.id);
    if (!res.ok) {
      await replyHtml(
        ctx,
        `❌ Не удалось снять ограничения: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`
      );
      return;
    }
    await replyHtml(ctx, `🔊 С ${mention(target.user)} сняты ограничения.`);
    await logManual(ctx, 'unmute', target.user, 'Ручное снятие ограничений');
  });

  bot.command('purge', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, с которого начать удаление, и отправьте /purge.');
      return;
    }
    const start = replied.message_id;
    const end = ctx.msg.message_id;
    if (end - start < 1) return;
    if (end - start > 100) {
      await replyHtml(ctx, `⚠️ Слишком большой диапазон (${end - start} сообщений). Максимум — 100.`);
      return;
    }
    const ids = [];
    for (let id = start; id <= end; id++) ids.push(id);
    const deleted = await deleteMessagesBatched(ctx.api, ctx.chat.id, ids);
    if (deleted === 0) {
      await replyHtml(ctx, '❌ Не удалось удалить сообщения (возможно, они старше 48 часов или у бота нет прав).');
    }
    await logManual(ctx, 'manual_delete', null, `Очищено сообщений: ${deleted}`);
  });

  bot.command('del', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно удалить.');
      return;
    }
    await deleteMessagesBatched(ctx.api, ctx.chat.id, [replied.message_id, ctx.msg.message_id]);
    await logManual(ctx, 'manual_delete', null, 'Удалено сообщение');
  });

  bot.command('pin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    if (!replied) {
      await replyHtml(ctx, 'ℹ️ Ответьте на сообщение, которое нужно закрепить.');
      return;
    }
    const res = await tg(ctx.api.pinChatMessage(ctx.chat.id, replied.message_id, { disable_notification: true }));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось закрепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение закреплено.');
  });

  bot.command('unpin', async (ctx) => {
    if (!(await ensureAdmin(ctx))) return;
    const replied = ctx.msg?.reply_to_message;
    const res = replied
      ? await tg(ctx.api.unpinChatMessage(ctx.chat.id, replied.message_id))
      : await tg(ctx.api.unpinChatMessage(ctx.chat.id));
    if (!res.ok) {
      await replyHtml(ctx, `❌ Не удалось открепить: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`);
      return;
    }
    await replyHtml(ctx, '📌 Сообщение откреплено.');
  });
}

async function handleManualPunish(ctx, type) {
  if (!(await ensureAdmin(ctx))) return;
  const raw = String(ctx.match || '').trim();
  const target = resolveTarget(ctx, raw);
  if (!target) {
    await replyHtml(
      ctx,
      `ℹ️ Ответьте на сообщение пользователя или укажите его ID:\n<code>/${type} 123456789 причина</code>`
    );
    return;
  }
  if (target.user.id === ctx.from.id) {
    await replyHtml(ctx, '🙃 Нельзя применить команду к самому себе.');
    return;
  }
  const settings = await getSettings(ctx.chat.id);
  const defaultReasons = { ban: 'Ручной бан', kick: 'Ручное исключение', unban: 'Ручной разбан' };
  const reason = target.reasonText || defaultReasons[type];

  let res;
  if (type === 'unban') {
    res = await tg(ctx.api.unbanChatMember(ctx.chat.id, target.user.id, { only_if_banned: true }));
  } else {
    res = await executePunishment(ctx.api, ctx.chat.id, target.user.id, type, 0);
    if (res.ok) await bumpStats(ctx.chat.id, { punishments: 1 });
  }
  const who = mention(target.user);
  if (!res.ok) {
    await replyHtml(
      ctx,
      `❌ Не удалось выполнить действие: ${escapeHtml(truncate(res.error || 'неизвестная ошибка', 200))}`
    );
    return;
  }
  const messages = {
    ban: `🚫 ${who} забанен(а).`,
    kick: `👟 ${who} исключён(а) из чата.`,
    unban: `✅ ${who} разбанен(а).`,
  };
  const suffix = target.reasonText ? `\nПричина: ${escapeHtml(truncate(target.reasonText, 300))}` : '';
  await replyHtml(ctx, `${messages[type]}${suffix}`);
  await logEvent({
    api: ctx.api,
    chatId: ctx.chat.id,
    chatTitle: ctx.chat.title || '',
    settings,
    entry: { type, userId: target.user.id, userName: fullName(target.user), reason, by: moderatorName(ctx.from) },
  });
}

async function deleteMessagesBatched(api, chatId, ids) {
  let deleted = 0;
  const batchSize = 15;
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const results = await Promise.all(chunk.map((id) => tg(api.deleteMessage(chatId, id))));
    deleted += results.filter((r) => r.ok).length;
    if (i + batchSize < ids.length) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return deleted;
}

// ---------- events ----------

async function handleNewMember({ api, chat, user, replyTo }) {
  if (!chat || chat.type === 'private' || !user || user.is_bot) return;
  const chatId = chat.id;
  const settings = await getSettings(chatId);
  if (
    !settings.welcome.enabled &&
    !settings.captcha.enabled &&
    !settings.sandbox?.enabled &&
    !settings.spamDb?.enabled
  ) {
    return;
  }
  await saveChatInfo(chat, { active: true });

  // Защита от дублирования: Telegram может прислать и chat_member, и new_chat_members
  const first = await kvSetNX(`join:${chatId}:${user.id}`, '1', 30);
  if (!first) return;

  // Проверка по внешним базам спамеров (CAS / LOLS) до капчи и приветствия
  if (settings.spamDb?.enabled && settings.spamDb.onJoin) {
    try {
      const hit = await checkSpamDb(user.id, settings);
      if (hit.hit) {
        const action = settings.spamDb.action === 'kick' ? 'kick' : 'ban';
        const res = await executePunishment(api, chatId, user.id, action, 0);
        if (replyTo) await tg(api.deleteMessage(chatId, replyTo));
        await bumpStats(chatId, { spam: 1, ...(res.ok ? { punishments: 1 } : {}) });
        await logEvent({
          api,
          chatId,
          chatTitle: chat.title || '',
          settings,
          entry: {
            type: action,
            userId: user.id,
            userName: fullName(user),
            reason: hit.reason || 'Пользователь в базе спамеров',
            filter: 'spamDb',
            by: 'База спамеров',
            ...(res.ok ? {} : { error: res.error }),
          },
        });
        return;
      }
    } catch (error) {
      console.warn('[spamdb join]', error?.message || error);
    }
  }

  if (settings.welcome.enabled) {
    try {
      await sendWelcome({ api, chat, chatId, user, settings, replyTo });
    } catch (error) {
      console.warn('[welcome]', error?.message || error);
    }
  }
  if (settings.captcha.enabled) {
    try {
      const res = await createCaptcha({ api, chatId, chatTitle: chat.title, user, settings, replyTo });
      // Если капчу не удалось выдать (нет прав и т.п.) — включаем песочницу, чтобы новичок был под присмотром
      if (res && !res.ok && !res.skipped && settings.sandbox?.enabled) {
        await startTrustForNewMember(chatId, user, settings);
      }
    } catch (error) {
      console.warn('[captcha]', error?.message || error);
    }
  } else if (settings.sandbox?.enabled) {
    try {
      await startTrustForNewMember(chatId, user, settings);
    } catch (error) {
      console.warn('[sandbox]', error?.message || error);
    }
  }
}

async function handleChatMigration(chat, newChatId) {
  try {
    await migrateChatData(chat.id, newChatId, chat);
    await sendHtml(
      await getApi(),
      newChatId,
      '✅ Чат стал супергруппой — настройки, статистика и журнал антиспама перенесены автоматически.'
    );
  } catch (error) {
    console.warn('[migration]', error?.message || error);
  }
}

function registerEvents(bot) {
  bot.callbackQuery(/^cap:/, async (ctx) => {
    const message = ctx.callbackQuery.message;
    const chat = message?.chat;
    const user = ctx.callbackQuery.from;
    if (!chat) {
      await ctx.answerCallbackQuery({ text: 'Чат не найден.' }).catch(() => {});
      return;
    }
    try {
      const res = await handleCaptchaCallback({
        api: ctx.api,
        chatId: chat.id,
        chatTitle: chat.title || '',
        user,
        data: ctx.callbackQuery.data,
      });
      await ctx
        .answerCallbackQuery({ text: res.answer, show_alert: Boolean(res.alert) })
        .catch(() => {});
      if (res.expired) {
        const settings = await getSettings(chat.id);
        await processExpiredCaptchas({
          api: ctx.api,
          chatId: chat.id,
          chatTitle: chat.title || '',
          settings,
        });
      }
    } catch (error) {
      console.error('[captcha callback]', error);
      await ctx
        .answerCallbackQuery({ text: 'Ошибка, попробуйте позже.' })
        .catch(() => {});
    }
  });

  bot.on('my_chat_member', async (ctx) => {
    const upd = ctx.myChatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldStatus = upd.old_chat_member?.status;
    const newStatus = upd.new_chat_member?.status;

    if (newStatus === 'left' || newStatus === 'kicked') {
      await markChatInactive(chat.id);
      return;
    }
    if (newStatus === 'member' || newStatus === 'administrator' || newStatus === 'restricted') {
      await saveChatInfo(chat, { active: true });
      const wasAbsent = oldStatus === 'left' || oldStatus === 'kicked';
      if (wasAbsent) {
        const text = `👋 Спасибо, что добавили меня в чат «${escapeHtml(
          (chat.title || '').slice(0, 100)
        )}»!\n\nЯ помогаю бороться со спамом: ссылки, стоп-слова, флуд, КАПС, эмодзи, пересылки из каналов и капча для новичков.\n\n⚠️ Чтобы я видел все сообщения и мог удалять их, выдайте мне права администратора.\n⚙️ Настройка фильтров: /settings (для администраторов чата).\n📖 Справка: /help`;
        await sendHtml(ctx.api, chat.id, text);
      } else if (newStatus === 'administrator' && oldStatus === 'member') {
        await sendHtml(
          ctx.api,
          chat.id,
          '✅ Права администратора получены. Теперь я могу удалять сообщения, ограничивать и блокировать нарушителей.\n⚙️ Настройка: /settings'
        );
      }
    }
  });

  bot.on('chat_member', async (ctx) => {
    const upd = ctx.chatMember;
    const chat = upd.chat;
    if (!chat || !['group', 'supergroup'].includes(chat.type)) return;
    const oldM = upd.old_chat_member;
    const newM = upd.new_chat_member;
    const oldStatus = oldM?.status;
    const wasOut = oldStatus === 'left' || oldStatus === 'kicked';
    const joined =
      wasOut && (newM.status === 'member' || (newM.status === 'restricted' && newM.is_member));
    if (!joined) return;
    try {
      await handleNewMember({ api: ctx.api, chat, user: newM.user, replyTo: null });
    } catch (error) {
      console.warn('[chat_member]', error?.message || error);
    }
  });

  bot.on('message', async (ctx) => {
    const msg = ctx.msg;
    const chat = ctx.chat;
    if (!chat || !msg) return;
    if (!['group', 'supergroup'].includes(chat.type)) return;

    // Новые участники (сервисное сообщение)
    if (Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
      for (const user of msg.new_chat_members) {
        try {
          await handleNewMember({ api: ctx.api, chat, user, replyTo: msg.message_id });
        } catch (error) {
          console.warn('[new member]', error?.message || error);
        }
      }
      return;
    }

    // Апгрейд обычной группы до супергруппы — переносим настройки на новый ID
    if (msg.migrate_to_chat_id) {
      await handleChatMigration(chat, msg.migrate_to_chat_id);
      return;
    }

    // Прочие служебные сообщения
    if (
      msg.left_chat_member ||
      msg.new_chat_title ||
      msg.new_chat_photo ||
      msg.delete_chat_photo ||
      msg.group_chat_created ||
      msg.supergroup_chat_created ||
      msg.channel_chat_created ||
      msg.migrate_to_chat_id ||
      msg.migrate_from_chat_id ||
      msg.pinned_message
    ) {
      return;
    }

    const from = msg.from;
    if (!from || from.is_bot) return;
    if (msg.is_automatic_forward) return;

    const chatId = chat.id;
    const settings = await getSettings(chatId);
    if (!settings.enabled) return;

    // Сообщение от имени канала (не анонимный администратор этого чата)
    if (msg.sender_chat) {
      if (Number(msg.sender_chat.id) === Number(chatId)) return; // анонимный админ
      if (settings.forwards?.blockChannelSenders === false) return;
      const sender = msg.sender_chat;
      await tg(ctx.api.deleteMessage(chatId, msg.message_id));
      const ban = await tg(ctx.api.banChatSenderChat(chatId, sender.id));
      await bumpStats(chatId, { spam: 1, ...(ban.ok ? { punishments: 1 } : {}) });
      await logEvent({
        api: ctx.api,
        chatId,
        chatTitle: chat.title || '',
        settings,
        entry: {
          type: 'ban',
          userId: sender.id,
          userName: sender.title || sender.username || 'Канал',
          reason: `Сообщение от имени канала${sender.title ? ` «${truncate(sender.title, 60)}»` : ''}`,
          filter: 'channelSenders',
          by: 'Автомодерация',
          ...(ban.ok ? {} : { error: ban.error }),
        },
      });
      return;
    }

    // Новый участник ещё не прошёл капчу — его сообщения удаляем
    if (settings.captcha.enabled) {
      const pending = await getPendingCaptcha(chatId, from.id);
      if (pending) {
        if (!pending.expired) {
          await tg(ctx.api.deleteMessage(chatId, msg.message_id));
        }
        return;
      }
    }

    if (await isExempt(settings, chatId, from.id)) return;

    await bumpStats(chatId, { messages: 1 });

    // Песочница новичка: усиленные проверки первых сообщений
    let trust = null;
    if (settings.sandbox?.enabled) {
      try {
        trust = await getTrust(chatId, from.id);
      } catch {
        trust = null;
      }
    }
    const inSandbox = Boolean(trust && !trust.trusted);

    if (inSandbox) {
      // 1) Повторная проверка по внешним базам (ловим «спящих» спамеров)
      if (settings.spamDb?.enabled && settings.spamDb.inSandbox) {
        try {
          const hit = await checkSpamDb(from.id, settings);
          if (hit.hit) {
            await applyViolation({
              api: ctx.api,
              chatId,
              chat,
              settings,
              message: msg,
              user: from,
              violation: {
                filter: 'spamDb',
                reason: hit.reason || 'Пользователь в базе спамеров',
                action: settings.spamDb.action || 'ban',
                muteMinutes: 60,
              },
            });
            return;
          }
        } catch (error) {
          console.warn('[spamdb sandbox]', error?.message || error);
        }
      }

      // 2) Описание профиля (bio) на первом сообщении — один раз
      if (settings.sandbox.checkBio && !trust.bioChecked && Number(trust.count || 0) === 0) {
        trust.bioChecked = true;
        try {
          const bioRes = await tg(ctx.api.getChat(from.id));
          if (bioRes.ok && bioRes.result?.bio) {
            const bioCheck = analyzeBio(bioRes.result.bio, settings);
            if (bioCheck.hit) {
              await saveTrust(chatId, from.id, trust);
              await applyViolation({
                api: ctx.api,
                chatId,
                chat,
                settings,
                message: msg,
                user: from,
                violation: {
                  filter: 'sandbox',
                  reason: bioCheck.reason,
                  action: settings.sandbox.action,
                  muteMinutes: 60,
                },
              });
              return;
            }
          }
        } catch {
          /* bio недоступен — пропускаем */
        }
        try {
          await saveTrust(chatId, from.id, trust);
        } catch {
          /* ignore */
        }
      }

      // 3) Усиленные проверки сообщения новичка
      const sb = analyzeSandboxMessage(msg, settings);
      if (sb.hit) {
        await applyViolation({
          api: ctx.api,
          chatId,
          chat,
          settings,
          message: msg,
          user: from,
          violation: {
            filter: 'sandbox',
            reason: sb.reason,
            action: settings.sandbox.action,
            muteMinutes: 60,
          },
        });
        return;
      }
    }

    let violation = null;
    try {
      violation = await runFilters({ msg, chatId, userId: from.id, settings });
    } catch (error) {
      console.warn('[filters]', error?.message || error);
      return;
    }
    if (violation) {
      try {
        await applyViolation({ api: ctx.api, chatId, chat, settings, message: msg, user: from, violation });
      } catch (error) {
        console.warn('[applyViolation]', error?.message || error);
      }
      return;
    }

    // Сообщение прошло все проверки — увеличиваем счётчик доверия в песочнице
    if (inSandbox) {
      try {
        trust.count = (Number(trust.count) || 0) + 1;
        if (trust.count >= (Number(settings.sandbox.messagesToTrust) || 3)) trust.trusted = true;
        await saveTrust(chatId, from.id, trust);
      } catch (error) {
        console.warn('[trust]', error?.message || error);
      }
    }
  });
}

// ---------- bot factory / update entrypoint ----------

function registerHandlers(bot) {
  bot.catch((err) => {
    console.error('[bot] unhandled error:', err?.error?.description || err?.error?.message || err?.message || err);
  });
  registerCommands(bot);
  registerEvents(bot);
}

export async function getBot() {
  const { botToken } = await getConfig();
  if (!botToken) throw new Error('Токен бота не задан. Укажите его в админке: «Настройки бота».');
  if (!g.__asbBot || g.__asbBotToken !== botToken) {
    const bot = new Bot(botToken);
    registerHandlers(bot);
    g.__asbBot = bot;
    g.__asbBotToken = botToken;
    g.__asbBotInit = bot
      .init()
      .then(() => bot)
      .catch((error) => {
        g.__asbBot = null;
        g.__asbBotToken = null;
        throw error;
      });
  }
  return g.__asbBotInit;
}

/** Точка входа для вебхука Telegram. */
export async function handleUpdate(update) {
  const bot = await getBot();

  // Ленивая очистка просроченных капч при любом обновлении в чате
  const chat =
    update?.message?.chat ||
    update?.edited_message?.chat ||
    update?.callback_query?.message?.chat ||
    update?.chat_member?.chat ||
    update?.my_chat_member?.chat;
  if (chat && ['group', 'supergroup'].includes(chat.type)) {
    try {
      const settings = await getSettings(chat.id);
      if (settings.enabled) {
        await processExpiredCaptchas({
          api: await getApi(),
          chatId: chat.id,
          chatTitle: chat.title || '',
          settings,
        });
      }
    } catch (error) {
      console.warn('[cleanup]', error?.message || error);
    }
  }

  await bot.handleUpdate(update);
}
