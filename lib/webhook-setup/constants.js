export const BOT_COMMANDS = [
  { command: 'help', description: 'Справка по командам' },
  { command: 'rules', description: 'Правила чата' },
  { command: 'report', description: 'Пожаловаться на сообщение' },
  { command: 'warns', description: 'Предупреждения пользователя' },
  { command: 'id', description: 'ID чата и пользователя' },
  { command: 'settings', description: 'Настройки чата (для админов)' },
  { command: 'admin', description: 'Веб-панель управления' },
];

export const ALLOWED_UPDATES = [
  'message',
  'edited_message',
  'callback_query',
  'my_chat_member',
  'chat_member',
];
