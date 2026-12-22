import { sanitizeSettings } from './sanitize-settings.js';

export function mergeSettings(current, patch) {
  const base = sanitizeSettings(current || {});
  if (!patch || typeof patch !== 'object') return base;
  const merged = { ...base };
  const scalarKeys = ['enabled', 'exemptAdmins', 'deleteSpam', 'silentMode', 'logChannelId', 'trustedUsers'];
  for (const key of scalarKeys) {
    if (key in patch) merged[key] = patch[key];
  }
  const sectionKeys = [
    'links',
    'stopWords',
    'flood',
    'duplicates',
    'caps',
    'emoji',
    'forwards',
    'spamDb',
    'sandbox',
    'captcha',
    'welcome',
    'warnings',
    'rules',
  ];
  for (const key of sectionKeys) {
    if (patch[key] && typeof patch[key] === 'object') {
      merged[key] = { ...base[key], ...patch[key] };
    }
  }
  return sanitizeSettings(merged);
}
