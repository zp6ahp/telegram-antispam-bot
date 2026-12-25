// @ts-check
import { getJSON } from '../store.js';
import { isAdminId, parseAdminIdList } from '../config.js';

export const CONFIG_KEY = 'app:config';

/** @param {any} config @param {any} userId @returns {boolean} */
export function isGlobalAdminInConfig(config, userId) {
  return isAdminId(config?.adminIds, userId);
}

export async function readConfigDoc() {
  const raw = await getJSON(CONFIG_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw;
}

/** @param {any} raw @returns {{ version: number, updatedAt: number, updatedBy: string, adminIds: number[], adminIdsConfigured: boolean, appUrl: string, botUsername: string, botId: number, authVersion: number, secrets: any }} */
export function normalizeDoc(raw) {
  /** @type {Record<string, any>} */
  const doc = raw && typeof raw === 'object' ? raw : {};
  return {
    version: 1,
    updatedAt: Number(doc.updatedAt) || 0,
    updatedBy: typeof doc.updatedBy === 'string' ? doc.updatedBy : '',
    adminIds: parseAdminIdList(Array.isArray(doc.adminIds) ? doc.adminIds : []),
    adminIdsConfigured: Boolean(doc.adminIdsConfigured),
    appUrl: typeof doc.appUrl === 'string' ? doc.appUrl : '',
    botUsername: typeof doc.botUsername === 'string' ? doc.botUsername : '',
    botId: Number(doc.botId) || 0,
    authVersion: Number(doc.authVersion) || 1,
    secrets: doc.secrets && typeof doc.secrets === 'object' ? doc.secrets : null,
  };
}
