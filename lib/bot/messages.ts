import type { AsbMessageContext } from '@/types/domain.ts';
import { getSettings } from '../settings-store.ts';
import { bumpStats } from '../chatdata.ts';
import { isExempt } from '../telegram.ts';
import { getPendingCaptcha } from '../captcha.ts';
import { getTrust } from '../sandbox.ts';
import { handleChannelSender } from './messages/channel-sender.ts';
import { handleServiceMessage } from './messages/service.ts';
import { blockIfPendingCaptcha } from './messages/captcha-gate.ts';
import { moderateMessage } from './messages/moderation.ts';

/** @param {AsbMessageContext} ctx @returns {Promise<void>} */
export async function handleMessage(ctx: AsbMessageContext): Promise<void> {
  const msg = ctx.msg;
  const chat = ctx.chat;
  if (!chat || !msg) return;
  if (!['group', 'supergroup'].includes(chat.type)) return;

  if (await handleServiceMessage({ ctx, chat, msg })) return;

  const chatId = chat.id;
  const settings = await getSettings(chatId);
  if (!settings.enabled) return;

  // Сообщение от имени канала (не анонимный администратор этого чата).
  // Проверяем ДО from.is_bot: у сообщений от канала from может отсутствовать
  // или быть служебным ботом Telegram.
  if (await handleChannelSender({ api: ctx.api, chat, chatId, settings, msg })) return;

  const from = msg.from;
  if (!from || from.is_bot) return;

  // Редактирование сообщения проверяем фильтрами, но не накручиваем статистику,
  // доверие песочницы и счётчики флуда/дубликатов.
  const isEdited = Boolean(msg.edit_date || ctx.editedMessage);

  // Независимые чтения (капча, права, песочница) выполняем параллельно.
  const trustPromise = settings.sandbox?.enabled
    ? getTrust(chatId, from.id).catch(() => null)
    : Promise.resolve(null);
  const pendingPromise = settings.captcha.enabled
    ? getPendingCaptcha(chatId, from.id)
    : Promise.resolve(null);
  const exemptPromise = isExempt(settings, chatId, from.id);
  const [pending, exempt, trust] = await Promise.all([pendingPromise, exemptPromise, trustPromise]);

  if (await blockIfPendingCaptcha({ api: ctx.api, chatId, msg, pending })) return;
  if (exempt) return;

  if (!isEdited) await bumpStats(chatId, { messages: 1 });

  const inSandbox = Boolean(trust && !trust.trusted);
  await moderateMessage({
    api: ctx.api,
    chat,
    chatId,
    settings,
    msg,
    user: from,
    trust,
    inSandbox,
    isEdited,
  });
}
