import { NextResponse } from 'next/server';
import { requireGlobalAdmin, parseChatId, NO_STORE } from '../api-auth.js';
import { getChatInfo } from '../chatdata.js';
import { getAds, createAd, updateAd, deleteAd } from './repository.js';
import { normalizeAdInput } from './validation.js';
import { readJsonBody } from '../http.js';
import { resolveRequestLocale, t } from '../i18n/index.js';

const adsErrorStatus = (err) => (err?.code === 'ADS_BUSY' ? 409 : 500);

function saveError(locale, err) {
  if (err?.code === 'ADS_BUSY') return t(locale, 'api.ads.busy');
  return t(locale, 'api.savePostFailed', { error: err?.message || err });
}

export async function handleAdsGet(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, t(locale, 'api.adsGlobalOnly'));
  if (error) return error;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return NextResponse.json({ ok: false, error: t(locale, 'api.invalidRequest') }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(url.searchParams.get('chatId'));
  if (!chatId) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatIdRequired') }, { status: 400, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatNotFound') }, { status: 404, headers: NO_STORE });
  }
  const ads = await getAds(chatId);
  return NextResponse.json({ ok: true, ads, chat: { id: info.id, title: info.title } }, { headers: NO_STORE });
}

export async function handleAdsPost(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, t(locale, 'api.adsGlobalOnly'));
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: t(locale, 'api.expectedJson') }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(body.chatId);
  if (!chatId) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatIdRequired') }, { status: 400, headers: NO_STORE });
  }
  const info = await getChatInfo(chatId);
  if (!info) {
    return NextResponse.json({ ok: false, error: t(locale, 'api.chatNotFound') }, { status: 404, headers: NO_STORE });
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) {
    return NextResponse.json(
      { ok: false, error: norm.errorCodes.map((code) => t(locale, code)).join(' ') },
      { status: 400, headers: NO_STORE }
    );
  }
  try {
    const ad = await createAd(chatId, norm.fields);
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: saveError(locale, err) },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}

export async function handleAdsPut(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, t(locale, 'api.adsGlobalOnly'));
  if (error) return error;
  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: t(locale, 'api.expectedJson') }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(body.chatId);
  const id = String(body.id || '').trim();
  if (!chatId || !id) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.chatOrPostIdRequired') },
      { status: 400, headers: NO_STORE }
    );
  }
  const norm = normalizeAdInput(body);
  if (!norm.ok) {
    return NextResponse.json(
      { ok: false, error: norm.errorCodes.map((code) => t(locale, code)).join(' ') },
      { status: 400, headers: NO_STORE }
    );
  }
  try {
    const ad = await updateAd(chatId, id, norm.fields);
    if (!ad) {
      return NextResponse.json({ ok: false, error: t(locale, 'api.postNotFound') }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, ad }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: saveError(locale, err) },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}

export async function handleAdsDelete(req) {
  const locale = resolveRequestLocale(req);
  const { error } = await requireGlobalAdmin(req, t(locale, 'api.adsGlobalOnly'));
  if (error) return error;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return NextResponse.json({ ok: false, error: t(locale, 'api.invalidRequest') }, { status: 400, headers: NO_STORE });
  }
  const chatId = parseChatId(url.searchParams.get('chatId'));
  const id = String(url.searchParams.get('id') || '').trim();
  if (!chatId || !id) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.chatOrPostIdRequired') },
      { status: 400, headers: NO_STORE }
    );
  }
  try {
    const removed = await deleteAd(chatId, id);
    if (!removed) {
      return NextResponse.json({ ok: false, error: t(locale, 'api.postNotFound') }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, removed: id }, { headers: NO_STORE });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: t(locale, 'api.deletePostFailed', { error: err?.message || err }) },
      { status: adsErrorStatus(err), headers: NO_STORE }
    );
  }
}
