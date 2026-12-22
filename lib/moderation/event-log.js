import { addLog } from '../chatdata.js';
import { tg } from '../telegram.js';
import { escapeHtml, mention, truncate, formatDuration } from '../format.js';
import { FILTER_LABELS, LOG_LABELS } from '../labels.js';

function channelMessage(chatTitle, entry) {
  const label = LOG_LABELS[entry.type] || entry.type;
  const lines = [`🛡️ <b>${escapeHtml(label)}</b>`];
  if (chatTitle) lines.push(`Чат: ${escapeHtml(chatTitle)}`);
  if (entry.userId) {
    lines.push(`Пользователь: ${mention({ id: entry.userId, first_name: entry.userName || `ID ${entry.userId}` })}`);
  }
  if (entry.filter && FILTER_LABELS[entry.filter]) lines.push(`Фильтр: ${FILTER_LABELS[entry.filter]}`);
  if (entry.reason) lines.push(`Причина: ${escapeHtml(truncate(entry.reason, 300))}`);
  if (entry.snippet) lines.push(`Сообщение: <blockquote>${escapeHtml(truncate(entry.snippet, 200))}</blockquote>`);
  if (entry.minutes) lines.push(`Длительность: ${formatDuration(entry.minutes * 60000)}`);
  if (entry.count && entry.max) lines.push(`Предупреждения: ${entry.count}/${entry.max}`);
  if (entry.by) lines.push(`Модератор: ${escapeHtml(entry.by)}`);
  if (entry.error) lines.push(`Ошибка: ${escapeHtml(truncate(entry.error, 200))}`);
  return lines.join('\n');
}

export async function logEvent({ api, chatId, chatTitle, settings, entry }) {
  const saved = await addLog(chatId, entry);
  if (settings?.logChannelId) {
    const res = await tg(
      api.sendMessage(settings.logChannelId, channelMessage(chatTitle, entry), {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      })
    );
    if (!res.ok) console.warn('[logChannel]', res.error);
  }
  return saved;
}
