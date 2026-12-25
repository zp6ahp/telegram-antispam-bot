import * as v from 'valibot';
import { parseAdminIdList } from '../config.ts';

const DOC_KEYS = [
  'version',
  'updatedAt',
  'updatedBy',
  'adminIds',
  'adminIdsConfigured',
  'appUrl',
  'botUsername',
  'botId',
  'authVersion',
  'secrets',
] as const;

function normalizeInput(raw: unknown): Record<string, unknown> {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...src };
  for (const key of DOC_KEYS) {
    if (!(key in out)) out[key] = undefined;
  }
  return out;
}

/**
 * Valibot-схема документа конфигурации `app:config`.
 * Секреты намеренно пропускаются как есть (любой объект): их расшифровка и признак
 * `secretsUnreadable` вычисляются в effective/update, чтобы не подменять повреждённый
 * блоб на null и не терять диагностику.
 */
export const ConfigDocSchema = v.pipe(
  v.unknown(),
  v.transform(normalizeInput),
  v.object({
    version: v.pipe(
      v.unknown(),
      v.transform(() => 1),
      v.number()
    ),
    updatedAt: v.pipe(
      v.unknown(),
      v.transform((value) => Number(value) || 0),
      v.number()
    ),
    updatedBy: v.pipe(
      v.unknown(),
      v.transform((value) => (typeof value === 'string' ? value : '')),
      v.string()
    ),
    adminIds: v.pipe(
      v.unknown(),
      v.transform((value) => parseAdminIdList(Array.isArray(value) ? value : [])),
      v.array(v.number())
    ),
    adminIdsConfigured: v.pipe(
      v.unknown(),
      v.transform((value) => Boolean(value)),
      v.boolean()
    ),
    appUrl: v.pipe(
      v.unknown(),
      v.transform((value) => (typeof value === 'string' ? value : '')),
      v.string()
    ),
    botUsername: v.pipe(
      v.unknown(),
      v.transform((value) => (typeof value === 'string' ? value : '')),
      v.string()
    ),
    botId: v.pipe(
      v.unknown(),
      v.transform((value) => Number(value) || 0),
      v.number()
    ),
    authVersion: v.pipe(
      v.unknown(),
      v.transform((value) => Number(value) || 1),
      v.number()
    ),
    secrets: v.pipe(
      v.unknown(),
      v.transform((value): Record<string, unknown> | null =>
        value && typeof value === 'object' ? (value as Record<string, unknown>) : null
      )
    ),
  })
);

export type ConfigDoc = v.InferOutput<typeof ConfigDocSchema>;
