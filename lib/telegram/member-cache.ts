import type { AsbChatId } from '@/types/domain.ts';
import { getJSON, setJSON } from '../store.ts';
import { getApi } from './api.ts';

const MEMBER_TTL_MS = 5 * 60 * 1000;
// Ошибку Telegram нельзя кэшировать как «обычный участник» на 5 минут: иначе
// администратор во время сбоя API может попасть под модерацию.
const MEMBER_ERROR_TTL_MS = 10 * 1000;

export interface MemberCacheRecord {
  status: string;
  customTitle: string;
  freshUntil: number;
}

/**
 * Кэширует информацию об участнике чата на 5 минут,
 * чтобы не дёргать Telegram API на каждое сообщение.
 * Неопределённый статус (ошибка API) кэшируется только на 10 секунд.
 */
export async function getMemberCached(chatId: AsbChatId, userId: number): Promise<MemberCacheRecord> {
  const key = `member:${chatId}:${userId}`;
  const cached = await getJSON<MemberCacheRecord>(key, null);
  if (cached && cached.freshUntil > Date.now()) return cached;

  let status = 'unknown';
  let customTitle = '';
  let failed = false;
  try {
    const api = await getApi();
    const member = await api.getChatMember(chatId, userId);
    status = member.status || 'unknown';
    if (status === 'unknown') failed = true;
    customTitle = member.custom_title || '';
  } catch (error) {
    const e = error as { description?: string; message?: string } | null | undefined;
    const msg = String(e?.description || e?.message || '');
    if (/participant|not found|USER_NOT_PARTICIPANT/i.test(msg)) {
      status = 'left';
    } else {
      failed = true;
    }
  }
  // Если Telegram временно недоступен, но ранее пользователь был известен как
  // администратор — сохраняем этот статус на короткое время, чтобы не скрывать
  // его чаты и не модерировать его во время сбоя.
  if (failed && cached && (cached.status === 'creator' || cached.status === 'administrator')) {
    const preserved: MemberCacheRecord = { ...cached, freshUntil: Date.now() + MEMBER_ERROR_TTL_MS };
    await setJSON(key, preserved, Math.floor(MEMBER_ERROR_TTL_MS / 1000) + 5);
    return preserved;
  }
  const ttlMs = failed ? MEMBER_ERROR_TTL_MS : MEMBER_TTL_MS;
  const data: MemberCacheRecord = {
    status,
    customTitle,
    freshUntil: Date.now() + ttlMs,
  };
  await setJSON(key, data, Math.floor(ttlMs / 1000) + 5);
  return data;
}
