import * as v from 'valibot';

export const SCHEDULE_TYPES = ['once', 'daily', 'weekly', 'interval'] as const;
export type AdScheduleType = (typeof SCHEDULE_TYPES)[number];

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const AdScheduleSchema = v.object({
  type: v.picklist(SCHEDULE_TYPES),
  time: v.string(),
  days: v.array(v.number()),
  intervalHours: v.number(),
  timezone: v.string(),
  runAt: v.number(),
});

const adFieldsShape = {
  name: v.string(),
  text: v.string(),
  photoUrl: v.string(),
  buttonText: v.string(),
  buttonUrl: v.string(),
  pin: v.boolean(),
  disableNotification: v.boolean(),
  deleteAfterMinutes: v.number(),
  enabled: v.boolean(),
  schedule: AdScheduleSchema,
};

/**
 * Valibot-схема полей рекламного поста: правила валидации и типы в одном месте.
 * Сообщения check-правил — это коды ошибок API, которые normalizeAdInput возвращает в errorCodes.
 */
export const AdFieldsSchema = v.pipe(
  v.object(adFieldsShape),
  v.check((f) => f.text.length > 0, 'api.ads.textRequired'),
  v.check((f) => f.text.length <= 4096, 'api.ads.textTooLong'),
  v.check((f) => !f.photoUrl || isHttpUrl(f.photoUrl), 'api.ads.photoInvalid'),
  v.check((f) => !(f.photoUrl && f.text.length > 1024), 'api.ads.captionTooLong'),
  v.check((f) => !(f.buttonText && !f.buttonUrl), 'api.ads.buttonUrlRequired'),
  v.check((f) => !(f.buttonUrl && !f.buttonText), 'api.ads.buttonTextRequired'),
  v.check((f) => f.buttonText.length <= 64, 'api.ads.buttonTextTooLong'),
  v.check((f) => !f.buttonUrl || isHttpUrl(f.buttonUrl), 'api.ads.buttonUrlInvalid'),
  v.check((f) => f.schedule.type !== 'once' || f.schedule.runAt > 0, 'api.ads.dateRequired'),
  v.check((f) => f.schedule.type !== 'weekly' || f.schedule.days.length > 0, 'api.ads.dayRequired'),
  v.check(
    (f) =>
      f.schedule.type !== 'interval' ||
      (f.schedule.intervalHours >= 1 && f.schedule.intervalHours <= 168),
    'api.ads.intervalInvalid'
  )
);

export const AdInflightSchema = v.nullable(
  v.object({
    runAt: v.optional(v.number()),
    idempotencyKey: v.optional(v.string()),
    startedAt: v.optional(v.number()),
  })
);

export const AdSchema = v.object({
  id: v.string(),
  chatId: v.number(),
  ...adFieldsShape,
  nextRunAt: v.number(),
  sentCount: v.number(),
  lastRunAt: v.number(),
  lastError: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  lastMessageId: v.optional(v.number()),
  retryCount: v.optional(v.number()),
  inFlight: v.optional(AdInflightSchema),
  manualInFlight: v.optional(AdInflightSchema),
});

export type AdSchedule = v.InferOutput<typeof AdScheduleSchema>;
export type AdFields = v.InferOutput<typeof AdFieldsSchema>;
export type Ad = v.InferOutput<typeof AdSchema>;
