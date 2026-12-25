import type { AsbNavItem, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';
export const GROUPS: AsbNavItem[] = [
  { id: 'main', icon: '⚙️', labelKey: 'nav.group.main' },
  { id: 'antispam', icon: '🛡️', labelKey: 'nav.group.antispam' },
  { id: 'ads', icon: '📣', labelKey: 'nav.group.ads', globalOnly: true },
];

export const TABS: AsbNavItem[] = [
  { id: 'system', group: 'main', icon: '⚙️', labelKey: 'nav.tab.system', globalOnly: true },
  { id: 'rules', group: 'main', icon: '📜', labelKey: 'nav.tab.rules' },
  { id: 'logs', group: 'main', icon: '🗂️', labelKey: 'nav.tab.logs' },
  { id: 'text', group: 'antispam', icon: '🛑', labelKey: 'nav.tab.text' },
  { id: 'newbies', group: 'antispam', icon: '🧪', labelKey: 'nav.tab.newbies' },
  { id: 'warnings', group: 'antispam', icon: '⚠️', labelKey: 'nav.tab.warnings' },
  { id: 'ads', group: 'ads', icon: '📣', labelKey: 'nav.tab.ads', globalOnly: true },
];

export const SETTINGS_TABS = ['rules', 'text', 'newbies', 'warnings'];

export function makeSysDraft(system: Partial<AsbSystemView> | null | undefined): AsbSysDraft {
  return {
    botToken: '',
    webhookSecret: '',
    setupSecret: '',
    casApiKey: '',
    newPassword: '',
    newPasswordConfirm: '',
    adminIds: (system?.adminIds || []).join('\n'),
    appUrl: system?.appUrlPanel || '',
  };
}

export function randomSecretHex() {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
