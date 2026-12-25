import type { AsbChatId, AsbLogEntry, AsbLogEntryInput, AsbSettings, AsbTelegramApi } from '@/types/domain.ts';
import { addLog } from '../chatdata.ts';
import { tg } from '../telegram.ts';
import { escapeHtml, mention, truncate, formatDuration } from '../format.ts';
import { filterLabel, logLabel } from '../labels.ts';
import { settingsLocale } from '../bot/helpers/locale.ts';
import { t } from '../i18n/index.ts';
import { logger } from '../logger.ts';

function channelMessage(chatTitle: string, entry: AsbLogEntryInput, locale: string): string {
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

export async function logEvent({
  api,
  chatId,
  chatTitle = '',
  settings = null,
  entry,
}: {
  api: AsbTelegramApi;
  chatId: AsbChatId;
  chatTitle?: string;
  settings?: AsbSettings | null;
  entry: AsbLogEntryInput;
}): Promise<AsbLogEntry | null> {
  const saved = await addLog(chatId, entry);
  if (settings?.logChannelId) {
    const locale = settingsLocale(settings);
    const res = await tg(() =>
      api.sendMessage(settings.logChannelId, channelMessage(chatTitle, entry, locale), {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      })
    );
    if (!res.ok) logger.warn('[logChannel]', res.error);
  }
  return saved;
}
