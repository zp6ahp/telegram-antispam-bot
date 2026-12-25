import { apiError, apiErrorPayload } from '../lib/api-response.js';
import { AppError, errorCode, localizeError } from '../lib/errors.js';
import { API_ERROR_CODES, API_ERROR_CODE_SET, isApiErrorCode } from '../lib/error-codes.js';
import type { ApiErrorBody, ApiErrorCode } from '../lib/error-codes.js';
import { requireSession, requireGlobalAdmin, parseChatId } from '../lib/api-auth.js';
import { resolveChat } from '../lib/api/chat-access.js';

const payload: ApiErrorBody = apiErrorPayload('en', 'api.unauthorized');
const code: ApiErrorCode = payload.code as ApiErrorCode;
const okFalse: false = payload.ok;
const message: string = payload.error;

// @ts-expect-error ApiErrorBody.ok must stay literal false
const badOk: true = payload.ok;

// @ts-expect-error unknown codes must not be assignable to ApiErrorCode
const badCode: ApiErrorCode = 'api.notARealCode';

const catalogBody: ApiErrorBody = { ok: false, code: API_ERROR_CODES[0], error: message };
const err = new AppError('api.forbidden', { reason: 'typecheck' });
const errCode: string = err.code;
const errParams: Record<string, unknown> = err.params;
const result = errorCode('api.unauthorized', { reason: 'typecheck' });
const localized: string = localizeError('en', err);
const localizedUnknown: string = localizeError('ru', 'api.unauthorized');
const known: boolean = isApiErrorCode('api.forbidden');
const catalogSize: number = API_ERROR_CODES.length;
const setSize: number = API_ERROR_CODE_SET.size;
const res = apiError('en', 'api.expectedJson', undefined, 400);
const resStatus: number = res.status;

async function authAndChatContractChecks() {
  const sessionResult = await requireSession(new Request('https://example.test/'));
  if (sessionResult.error) {
    const response: Response = sessionResult.error;
    void response;
  }
  if (sessionResult.session) {
    const globalFlag: boolean = Boolean(sessionResult.session.global);
    const via: string = sessionResult.session.via;
    void globalFlag; void via;
  }

  const adminResult = await requireGlobalAdmin(new Request('https://example.test/'), 'api.adsGlobalOnly');
  if (adminResult.error) {
    const status: number = adminResult.error.status;
    void status;
  }
  if (adminResult.session) {
    const globalFlag: boolean = Boolean(adminResult.session.global);
    void globalFlag;
  }

  const chatResult = await resolveChat(new Request('https://example.test/'), '123');
  if (!chatResult.ok) {
    const status: number = chatResult.status;
    const body: ApiErrorBody = chatResult.body;
    void status; void body;
  } else {
    const chatId: string = chatResult.chatId;
    const via: string = chatResult.session.via;
    void chatId; void via;
  }

  const parsed = parseChatId('123');
  if (parsed) {
    const id: string = parsed;
    void id;
  }
}

export const apiContractTypeChecks = {
  authAndChatContractChecks,
  payload, code, okFalse, message, catalogBody, err, errCode, errParams,
  result, localized, localizedUnknown, known, catalogSize, setSize, res, resStatus,
  badOk, badCode,
};

// ---------- Telegram adapter <-> grammY compatibility contract ----------
// Адаптер lib/telegram/api.ts и lib/bot.ts приводит grammY Api/Bot к нашим минимальным
// интерфейсам. Эти проверки ломают typecheck, если grammY переименует метод или изменит
// форму результата, который мы используем.
import type { Api, Bot } from 'grammy';
import type { AsbTelegramApi, AsbTelegramMessageRef, AsbWebhookInfo, AsbTelegramUser, AsbChatMemberInfo } from './domain.ts';
import type { User, WebhookInfo, ChatMember } from 'grammy/types';

type MissingInGrammyApi = Exclude<keyof AsbTelegramApi, keyof Api>;
const grammyApiCoversAdapter: MissingInGrammyApi extends never ? true : never = true;

type MissingInGrammyBot = Exclude<'command' | 'on' | 'callbackQuery', keyof Bot>;
const grammyBotCoversRegistrar: MissingInGrammyBot extends never ? true : never = true;

type SendMessageResultCompatible = Awaited<ReturnType<Api['sendMessage']>> extends AsbTelegramMessageRef ? true : never;
const sendMessageResultCompatible: SendMessageResultCompatible = true;

type WebhookInfoCompatible = WebhookInfo extends AsbWebhookInfo ? true : never;
const webhookInfoCompatible: WebhookInfoCompatible = true;

type GrammyUserCompatible = User extends AsbTelegramUser ? true : never;
const grammyUserCompatible: GrammyUserCompatible = true;

type GrammyChatMemberCompatible = ChatMember extends AsbChatMemberInfo ? true : never;
const grammyChatMemberCompatible: GrammyChatMemberCompatible = true;

export const telegramAdapterContractChecks = {
  grammyApiCoversAdapter,
  grammyBotCoversRegistrar,
  sendMessageResultCompatible,
  webhookInfoCompatible,
  grammyUserCompatible,
  grammyChatMemberCompatible,
};
