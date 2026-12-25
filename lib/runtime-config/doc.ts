import * as v from 'valibot';
import { getJSON } from '../store.ts';
import { isAdminId } from '../config.ts';
import { ConfigDocSchema, type ConfigDoc } from './schema.ts';

export const CONFIG_KEY = 'app:config';

export function isGlobalAdminInConfig(
  config: { adminIds?: number[] } | null | undefined,
  userId: unknown
): boolean {
  return isAdminId(config?.adminIds, userId);
}

export async function readConfigDoc(): Promise<Record<string, unknown> | null> {
  const raw = await getJSON(CONFIG_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

/** Нормализует документ конфигурации через Valibot-схему (дефолты для старых версий). */
export function normalizeDoc(raw: unknown): ConfigDoc {
  return v.parse(ConfigDocSchema, raw);
}

export type { ConfigDoc };
