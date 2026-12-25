import type { AsbAd } from '@/types/domain.ts';
import type { AsbAdDraft } from '@/types/ui.ts';
function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function localTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function toLocalDateTimeInput(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function makeDraft(ad?: AsbAd | null): AsbAdDraft {
  return {
    id: ad?.id || '',
    name: ad?.name || '',
    text: ad?.text || '',
    photoUrl: ad?.photoUrl || '',
    buttonText: ad?.buttonText || '',
    buttonUrl: ad?.buttonUrl || '',
    pin: Boolean(ad?.pin),
    disableNotification: Boolean(ad?.disableNotification),
    deleteAfterMinutes: ad?.deleteAfterMinutes || 0,
    enabled: ad ? ad.enabled !== false : true,
    schedType: ad?.schedule?.type || 'daily',
    schedTime: ad?.schedule?.time || '12:00',
    schedDays: ad?.schedule?.days?.length ? ad.schedule.days : [1, 3, 5],
    schedInterval: ad?.schedule?.intervalHours || 24,
    schedRunAtLocal: ad?.schedule?.runAt
      ? toLocalDateTimeInput(ad.schedule.runAt)
      : toLocalDateTimeInput(Date.now() + 3600000),
    timezone: ad?.schedule?.timezone || localTimezone(),
  };
}

export function adToPayload(
  ad: AsbAd,
  chatId: number | string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    chatId,
    id: ad.id,
    name: ad.name || '',
    text: ad.text || '',
    photoUrl: ad.photoUrl || '',
    buttonText: ad.buttonText || '',
    buttonUrl: ad.buttonUrl || '',
    pin: Boolean(ad.pin),
    disableNotification: Boolean(ad.disableNotification),
    deleteAfterMinutes: Number(ad.deleteAfterMinutes) || 0,
    enabled: ad.enabled !== false,
    schedule: ad.schedule,
    ...overrides,
  };
}

export function draftToPayload(draft: AsbAdDraft, chatId: number | string): Record<string, unknown> {
  const tz = draft.timezone || localTimezone();
  const runAt =
    draft.schedType === 'once' && draft.schedRunAtLocal
      ? new Date(draft.schedRunAtLocal).getTime() || 0
      : 0;
  return {
    chatId,
    ...(draft.id ? { id: draft.id } : {}),
    name: draft.name,
    text: draft.text,
    photoUrl: draft.photoUrl,
    buttonText: draft.buttonText,
    buttonUrl: draft.buttonUrl,
    pin: draft.pin,
    disableNotification: draft.disableNotification,
    deleteAfterMinutes: Number(draft.deleteAfterMinutes) || 0,
    enabled: draft.enabled,
    schedule: {
      type: draft.schedType,
      time: draft.schedTime || '12:00',
      days: draft.schedType === 'weekly' ? draft.schedDays : [],
      intervalHours: Number(draft.schedInterval) || 24,
      timezone: tz,
      runAt,
    },
  };
}
