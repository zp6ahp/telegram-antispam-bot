import type { AsbMessageEntity, AsbSettings, AsbTelegramMessage } from '@/types/domain.ts';
import { analyzeLinks } from '../moderation/text/links.ts';
import { t, DEFAULT_LOCALE} from '../i18n/index.ts';

const SANDBOX_ENTITY_KEYS: Record<string, string> = {
  url: 'mod.sandbox.label.url',
  text_link: 'mod.sandbox.label.text_link',
  mention: 'mod.sandbox.label.mention',
  custom_emoji: 'mod.sandbox.label.custom_emoji',
};

type SandboxMediaField = 'photo' | 'document' | 'video' | 'animation' | 'sticker' | 'audio' | 'voice' | 'video_note' | 'contact' | 'location' | 'venue' | 'poll';
const SANDBOX_MEDIA_FIELDS: [SandboxMediaField, string][] = [
  ['photo', 'photo'],
  ['document', 'document'],
  ['video', 'video'],
  ['animation', 'animation'],
  ['sticker', 'sticker'],
  ['audio', 'audio'],
  ['voice', 'voice'],
  ['video_note', 'video_note'],
  ['contact', 'contact'],
  ['location', 'location'],
  ['venue', 'venue'],
  ['poll', 'poll'],
];

const TELEGRAM_LINK_RE = /(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/[^\s<>"']+|tg:\/\/[^\s<>"']+/i;

/** Ссылка ведёт на другой Telegram-чат/канал (t.me/…, инвайт, tg://…)? */
export function isTelegramChatLink(value: unknown): boolean {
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

/** Усиленные проверки сообщения для пользователя в песочнице. */
export function analyzeSandboxMessage(
  msg: AsbTelegramMessage,
  settings: AsbSettings,
  locale: string = DEFAULT_LOCALE
): { hit: boolean; reason?: string } {
  const s = settings.sandbox || {};
  const text = String(msg.text || msg.caption || '');

  if (s.blockForwards) {
    if (msg.forward_origin || msg.forward_from || msg.forward_from_chat || msg.forward_sender_name) {
      return { hit: true, reason: t(locale, 'mod.reason.sandbox.forward') };
    }
  }

  const entities: AsbMessageEntity[] = [
    ...(Array.isArray(msg.entities) ? msg.entities : []),
    ...(Array.isArray(msg.caption_entities) ? msg.caption_entities : []),
  ];

  // Отдельный запрет ссылок на другие чаты и каналы (t.me/…, инвайты, tg://…)
  if (s.blockTelegramLinks) {
    for (const e of entities) {
      if (!e) continue;
      let url = '';
      if (e.type === 'text_link') url = e.url || '';
      else if (
        e.type === 'url' &&
        typeof e.offset === 'number' &&
        typeof e.length === 'number' &&
        Number.isFinite(e.offset) &&
        Number.isFinite(e.length)
      ) {
        url = text.slice(e.offset, e.offset + e.length);
      }
      if (url && isTelegramChatLink(url)) {
        return { hit: true, reason: t(locale, 'mod.reason.sandbox.tgLink') };
      }
    }
    if (text && isTelegramChatLink(text)) {
      return { hit: true, reason: t(locale, 'mod.reason.sandbox.tgLink') };
    }
  }

  if (s.blockLinksMentions) {
    const badEntity = entities.find((e) => e?.type && SANDBOX_ENTITY_KEYS[e.type]);
    if (badEntity?.type) {
      return {
        hit: true,
        reason: t(locale, 'mod.reason.sandbox.forbidden', {
          label: t(locale, SANDBOX_ENTITY_KEYS[badEntity.type]),
        }),
      };
    }
    if (text) {
      const links = analyzeLinks(
        text,
        {
          allowEmails: true,
          blockInvites: true,
          blockUsernames: true,
          allowDomains: [],
        },
        locale
      );
      if (links.hit) {
        return { hit: true, reason: t(locale, 'mod.reason.sandbox.forbidden', { label: links.reason }) };
      }
    }
  }

  if (Number(s.maxMessageLength) > 0 && text.length > Number(s.maxMessageLength)) {
    return {
      hit: true,
      reason: t(locale, 'mod.reason.sandbox.tooLong', {
        length: text.length,
        max: s.maxMessageLength,
      }),
    };
  }

  if (s.blockMedia) {
    for (const [field, key] of SANDBOX_MEDIA_FIELDS) {
      if (msg[field]) {
        return {
          hit: true,
          reason: t(locale, 'mod.reason.sandbox.forbidden', {
            label: t(locale, `mod.sandbox.media.${key}`),
          }),
        };
      }
    }
  }

  return { hit: false };
}
