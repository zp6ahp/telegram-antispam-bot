import { getJSON, setJSON } from './store.js';
import { analyzeLinks, analyzeStopWords } from './moderation/text-analysis.js';
import { isChatAdmin } from './telegram.js';

/**
 * «Песочница» для новичков: после входа (и прохождения капчи) пользователь
 * помечается как непроверенный и остаётся таким, пока не отправит N сообщений,
 * прошедших усиленные проверки. После этого он становится доверенным (is_trusted).
 * Отсутствие записи = пользователь не в песочнице (старые участники не затрагиваются).
 */

// Непроверенный новичок не должен «зависать» в песочнице 90 дней: если он так и не
// дошёл до доверия, запись истекает через неделю. Доверенные записи живут 30 дней,
// после чего отсутствие записи трактуется как обычный (не песочный) участник.
export const UNTRUSTED_TRUST_TTL_SEC = 7 * 24 * 3600;
export const TRUSTED_TRUST_TTL_SEC = 30 * 24 * 3600;

const trustKey = (chatId, userId) => `trust:${chatId}:${userId}`;

export async function getTrust(chatId, userId) {
  const rec = await getJSON(trustKey(chatId, userId), null);
  return rec && typeof rec === 'object' ? rec : null;
}

export async function saveTrust(chatId, userId, rec) {
  const ttlSec = rec?.trusted ? TRUSTED_TRUST_TTL_SEC : UNTRUSTED_TRUST_TTL_SEC;
  await setJSON(
    trustKey(chatId, userId),
    { ...rec, updatedAt: Date.now() },
    ttlSec
  );
}

export async function startTrust(chatId, userId) {
  const existing = await getTrust(chatId, userId);
  if (existing) {
    await saveTrust(chatId, userId, existing);
    return existing;
  }
  const rec = {
    count: 0,
    trusted: false,
    bioChecked: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await saveTrust(chatId, userId, rec);
  return rec;
}

/** Заводит запись песочницы для нового участника (если она включена и он не админ/доверенный). */
export async function startTrustForNewMember(chatId, user, settings) {
  if (!settings?.sandbox?.enabled) return null;
  if (!user || user.is_bot) return null;
  if (settings.trustedUsers?.includes(String(user.id))) return null;
  try {
    if (await isChatAdmin(chatId, user.id)) return null;
  } catch {
    /* если не смогли проверить права — заводим песочницу */
  }
  return startTrust(chatId, user.id);
}

const SANDBOX_ENTITY_LABELS = {
  url: 'ссылка',
  text_link: 'скрытая ссылка',
  mention: 'упоминание @username',
  custom_emoji: 'премиум-эмодзи (custom_emoji)',
};

const SANDBOX_MEDIA_FIELDS = [
  ['photo', 'фото'],
  ['document', 'документ'],
  ['video', 'видео'],
  ['animation', 'анимация/GIF'],
  ['sticker', 'стикер'],
  ['audio', 'аудиофайл'],
  ['voice', 'голосовое сообщение'],
  ['video_note', 'видеокружок'],
  ['contact', 'контакт'],
  ['location', 'геолокация'],
  ['venue', 'место'],
  ['poll', 'опрос'],
];

const TELEGRAM_LINK_RE = /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>"']+|tg:\/\/[^\s<>"']+/i;

/** Ссылка ведёт на другой Telegram-чат/канал (t.me/…, инвайт, tg://…)? */
export function isTelegramChatLink(value) {
  const s = String(value || '').trim();
  if (!s) return false;
  if (TELEGRAM_LINK_RE.test(s)) return true;
  try {
    const withProto = /^[a-z]+:\/\//i.test(s) ? s : `https://${s}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return (
      url.protocol === 'tg:' ||
      host === 't.me' ||
      host === 'telegram.me' ||
      host === 'telegram.dog' ||
      host.endsWith('.t.me')
    );
  } catch {
    return false;
  }
}

/**
 * Усиленные проверки сообщения для пользователя в песочнице.
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeSandboxMessage(msg, settings) {
  const s = settings.sandbox || {};
  const text = String(msg.text || msg.caption || '');

  if (s.blockForwards) {
    if (msg.forward_origin || msg.forward_from || msg.forward_from_chat || msg.forward_sender_name) {
      return { hit: true, reason: 'Пересылка сообщения от новичка' };
    }
  }

  const entities = [
    ...(Array.isArray(msg.entities) ? msg.entities : []),
    ...(Array.isArray(msg.caption_entities) ? msg.caption_entities : []),
  ];

  // Отдельный запрет ссылок на другие чаты и каналы (t.me/…, инвайты, tg://…)
  if (s.blockTelegramLinks) {
    for (const e of entities) {
      if (!e) continue;
      let url = '';
      if (e.type === 'text_link') url = e.url || '';
      else if (e.type === 'url' && Number.isFinite(e.offset) && Number.isFinite(e.length)) {
        url = text.slice(e.offset, e.offset + e.length);
      }
      if (url && isTelegramChatLink(url)) {
        return { hit: true, reason: 'Запрещено для новичка: ссылка на другой чат или канал' };
      }
    }
    if (text && isTelegramChatLink(text)) {
      return { hit: true, reason: 'Запрещено для новичка: ссылка на другой чат или канал' };
    }
  }

  if (s.blockLinksMentions) {
    const badEntity = entities.find((e) => e && SANDBOX_ENTITY_LABELS[e.type]);
    if (badEntity) {
      return {
        hit: true,
        reason: `Запрещено для новичка: ${SANDBOX_ENTITY_LABELS[badEntity.type]}`,
      };
    }
    if (text) {
      const links = analyzeLinks(text, {
        allowEmails: true,
        blockInvites: true,
        blockUsernames: true,
        allowDomains: [],
      });
      if (links.hit) {
        return { hit: true, reason: `Запрещено для новичка: ${links.reason}` };
      }
    }
  }

  if (Number(s.maxMessageLength) > 0 && text.length > Number(s.maxMessageLength)) {
    return {
      hit: true,
      reason: `Слишком длинное сообщение для новичка (${text.length} символов, максимум ${s.maxMessageLength})`,
    };
  }

  if (s.blockMedia) {
    for (const [field, label] of SANDBOX_MEDIA_FIELDS) {
      if (msg[field]) {
        return { hit: true, reason: `Запрещено для новичка: ${label}` };
      }
    }
  }

  return { hit: false };
}

/**
 * Эвристика для описания профиля (bio): ссылка/инвайт/@username вместе со стоп-словом.
 * @returns {{hit:boolean, reason?:string}}
 */
export function analyzeBio(bio, settings) {
  const text = String(bio || '').trim();
  if (!text) return { hit: false };
  const hasLink =
    /(?:https?:\/\/|t\.me\/|www\.)/i.test(text) ||
    /(^|[^\w])@[a-zA-Z][a-zA-Z0-9_]{3,}/.test(text);
  if (!hasLink) return { hit: false };
  if (!settings.stopWords?.enabled) return { hit: false };
  const stop = analyzeStopWords(text, settings.stopWords);
  if (stop.hit) {
    return { hit: true, reason: `Подозрительная ссылка в описании профиля (${stop.reason})` };
  }
  return { hit: false };
}
