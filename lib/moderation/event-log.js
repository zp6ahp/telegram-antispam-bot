// @ts-check
import { addLog } from '../chatdata.ts';
import { tg } from '../telegram.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { filterLabel, logLabel } from '../labels.js';
import { settingsLocale } from '../bot/helpers/locale.js';
import { t } from '../i18n/index.js';

/** @param {string} chatTitle @param {AsbLogEntryInput} entry @param {string} locale @returns {string} */
function channelMessage(chatTitle, entry, locale) {
  const label = logLabel(entry.type, locale);
  const lines = [t(locale, 'log.channel.title', { label: escapeHtml(label) })];
  if (chatTitle) lines.push(t(locale, 'log.channel.chat', { title: escapeHtml(chatTitle) }));
  if (entry.userId) {
    lines.push(
      t(locale, 'log.channel.user', {
        who: mention({ id: entry.userId, first_name: entry.userName || `ID ${entry.userId}` }, locale),
      })
    );
  }
  if (entry.filter) {
    lines.push(t(locale, 'log.channel.filter', { name: escapeHtml(filterLabel(entry.filter, locale)) }));
  }
  if (entry.reason) lines.push(t(locale, 'log.channel.reason', { reason: escapeHtml(truncate(entry.reason, 300)) }));
  if (entry.snippet) {
    lines.push(t(locale, 'log.channel.message', { snippet: escapeHtml(truncate(entry.snippet, 200)) }));
  }
  if (entry.minutes) {
    lines.push(t(locale, 'log.channel.duration', { duration: formatDuration(entry.minutes * 60000, locale) }));
  }
  if (entry.count && entry.max) {
    lines.push(t(locale, 'log.channel.warnings', { count: entry.count, max: entry.max }));
  }
  if (entry.by) lines.push(t(locale, 'log.channel.moderator', { who: escapeHtml(entry.by) }));
  if (entry.error) lines.push(t(locale, 'log.channel.error', { error: escapeHtml(truncate(entry.error, 200)) }));
  return lines.join('\n');
}

/**
 * @param {{ api: AsbTelegramApi, chatId: any, chatTitle?: string, settings?: AsbSettings | null, entry: AsbLogEntryInput }} input
 * @returns {Promise<AsbLogEntry | null>}
 */
export async function logEvent({ api, chatId, chatTitle = '', settings = null, entry }) {
  const saved = await addLog(chatId, entry);
  if (settings?.logChannelId) {
    const locale = settingsLocale(settings);
    const res = await tg(() =>
      api.sendMessage(settings.logChannelId, channelMessage(chatTitle, entry, locale), {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      })
    );
    if (!res.ok) console.warn('[logChannel]', res.error);
  }
  return saved;
}
