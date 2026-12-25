import { NextResponse } from 'next/server';
import { requireGlobalAdmin, parseChatId, NO_STORE } from '../api-auth.ts';
import { getChatInfo } from '../chatdata.ts';
import { getAds, createAd, updateAd, deleteAd } from './repository.ts';
import { normalizeAdInput } from './validation.ts';
import { readJsonBody } from '../http.ts';
import { resolveRequestLocale, t } from '../i18n/index.ts';
import { apiError } from '../api-response.ts';

interface AdsError {
  code?: string;
  message?: string;
}

const adsErrorStatus = (err: unknown): number => ((err as AdsError | null | undefined)?.code === 'ADS_BUSY' ? 409 : 500);

function errorText(err: unknown): string {
  const e = err as AdsError | null | undefined;
  return String(e?.message || err);
}

function saveError(locale: string, err: unknown) {
  const e = err as AdsError | null | undefined;
  if (e?.code === 'ADS_BUSY') return apiError(locale, 'api.ads.busy', undefined, adsErrorStatus(e));
  return apiError(locale, 'api.savePostFailed', { error: errorText(e) }, adsErrorStatus(e));
}

/** Единый контракт ошибки валидации рекламы: code + errors[] + локализованный error. */
function validationError(locale: string, errorCodes: string[]) {
  const details = errorCodes.map((code) => t(locale, code)).join(' ');
  return apiError(locale, 'api.ads.validationFailed', { details }, 400, { errors: errorCodes });
}

export async function handleAdsGet(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.adsGlobalOnly');
  if (error) return error;
  const url = new URL(req.url);
  const chatId = parseChatId(url.searchParams.get('chatId'));
  if (!chatId) {
    return apiError(locale, 'api.chatIdRequired', undefined, 400);
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return apiError(locale, 'api.chatNotFound', undefined, 404);
  }
  const ads = await getAds(chatId);
  return NextResponse.json({ ok: true, ads, chat: { id: info.id, title: info.title } }, { headers: NO_STORE });
}

export async function handleAdsPost(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.adsGlobalOnly');
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return apiError(locale, 'api.expectedJson', undefined, 400);
  }
  const chatId = parseChatId(body.chatId);
  if (!chatId) {
    return apiError(locale, 'api.chatIdRequired', undefined, 400);
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return apiError(locale, 'api.chatNotFound', undefined, 404);
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) return validationError(locale, norm.errorCodes);
  try {
    const ad = await createAd(chatId, norm.fields);
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return saveError(locale, err);
  }
}

export async function handleAdsPut(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.adsGlobalOnly');
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return apiError(locale, 'api.expectedJson', undefined, 400);
  }
  const chatId = parseChatId(body.chatId);
  const id = String(body.id || '').trim();
  if (!chatId || !id) {
    return apiError(locale, 'api.chatOrPostIdRequired', undefined, 400);
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) return validationError(locale, norm.errorCodes);
  try {
    const ad = await updateAd(chatId, id, norm.fields);
    if (!ad) {
      return apiError(locale, 'api.postNotFound', undefined, 404);
    }
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return saveError(locale, err);
  }
}

export async function handleAdsDelete(req: Request) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, 'api.adsGlobalOnly');
  if (error) return error;
  const url = new URL(req.url);
  const chatId = parseChatId(url.searchParams.get('chatId'));
  const id = String(url.searchParams.get('id') || '').trim();
  if (!chatId || !id) {
    return apiError(locale, 'api.chatOrPostIdRequired', undefined, 400);
  }
  try {
    const removed = await deleteAd(chatId, id);
    if (!removed) {
      return apiError(locale, 'api.postNotFound', undefined, 404);
    }
    return NextResponse.json({ ok: true, removed: id }, { headers: NO_STORE });
  } catch (err) {
    return apiError(locale, 'api.deletePostFailed', { error: errorText(err) }, adsErrorStatus(err));
  }
}
