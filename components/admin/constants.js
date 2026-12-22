export const GROUPS = [
  { id: 'main', icon: '⚙️', label: 'Основные' },
  { id: 'antispam', icon: '🛡️', label: 'Антиспам' },
  { id: 'ads', icon: '📣', label: 'Реклама', globalOnly: true },
];

export const TABS = [
  { id: 'system', group: 'main', icon: '⚙️', label: 'Бот и доступ', globalOnly: true },
  { id: 'rules', group: 'main', icon: '📜', label: 'Правила и приветствие' },
  { id: 'logs', group: 'main', icon: '🗂️', label: 'Журнал' },
  { id: 'text', group: 'antispam', icon: '🛑', label: 'СТОП' },
  { id: 'newbies', group: 'antispam', icon: '🧪', label: 'Новички' },
  { id: 'warnings', group: 'antispam', icon: '⚠️', label: 'Предупреждения' },
  { id: 'ads', group: 'ads', icon: '📣', label: 'Посты и расписание', globalOnly: true },
];

export const SETTINGS_TABS = ['rules', 'text', 'newbies', 'warnings'];

export function makeSysDraft(system) {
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

