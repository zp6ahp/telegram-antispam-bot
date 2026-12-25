function pad2(/** @type {any} */ n) {
  return String(n).padStart(2, '0');
}

export function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function toLocalDateTimeInput(/** @type {any} */ ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function makeDraft(/** @type {any} */ ad) {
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

export function adToPayload(/** @type {any} */ ad, /** @type {any} */ chatId, overrides = {}) {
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

export function draftToPayload(/** @type {any} */ draft, /** @type {any} */ chatId) {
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
