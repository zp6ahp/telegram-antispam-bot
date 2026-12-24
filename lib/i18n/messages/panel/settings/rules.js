/* Строки настроек правил, приветствия и предупреждений. */
export default {
  'settings.rules.title': { en: '📜 Chat rules', ru: '📜 Правила чата', es: '📜 Reglas del chat' },
  'settings.rules.subtitle': {
    en: 'Shown by /rules, on the rules page, and available in the welcome message via {rules} and {rules_url}.',
    ru: 'Показываются по команде /rules, на странице правил и доступны в приветствии через {rules} и {rules_url}.',
    es: 'Se muestran con /rules, en la página de reglas y están disponibles en la bienvenida mediante {rules} y {rules_url}.',
  },
  'settings.rules.text.label': { en: 'Rules text', ru: 'Текст правил', es: 'Texto de las reglas' },
  'settings.rules.text.placeholder': {
    en: '1. No spam or advertising.\n2. No insults.\n3. Stay on topic.',
    ru: '1. Без спама и рекламы.\n2. Без оскорблений.\n3. Только по теме чата.',
    es: '1. Sin spam ni publicidad.\n2. Sin insultos.\n3. Solo temas del chat.',
  },
  'settings.welcome.title': { en: '👋 Welcome for new members', ru: '👋 Приветствие новых участников', es: '👋 Bienvenida para nuevos miembros' },
  'settings.welcome.subtitle': { en: 'Message received by everyone who joins the chat.', ru: 'Сообщение, которое получает каждый вступивший в чат.', es: 'Mensaje que recibe cada persona que entra al chat.' },
  'settings.welcome.enabled': { en: 'Send welcome message', ru: 'Отправлять приветствие', es: 'Enviar mensaje de bienvenida' },
  'settings.welcome.text.label': { en: 'Welcome text', ru: 'Текст приветствия', es: 'Texto de bienvenida' },
  'settings.welcome.text.hint': {
    en: 'Telegram HTML tags are supported: <b>, <i>, <a href=…>, <code>. Placeholders: {name} — member name with link, {chat} — chat title, {rules_url} — rules page link, {rules} — rules text.',
    ru: 'Доступны HTML-теги Telegram: <b>, <i>, <a href=…>, <code>. Подстановки: {name} — имя участника со ссылкой, {chat} — название чата, {rules_url} — ссылка на страницу правил, {rules} — текст правил.',
    es: 'Se admiten etiquetas HTML de Telegram: <b>, <i>, <a href=…>, <code>. Marcadores: {name} — nombre del miembro con enlace, {chat} — nombre del chat, {rules_url} — enlace a la página de reglas, {rules} — texto de las reglas.',
  },
  'settings.welcome.text.placeholder': {
    en: '👋 Welcome, {name}!\nPlease read the <a href="{rules_url}">chat rules</a>.',
    ru: '👋 Добро пожаловать, {name}!\nПожалуйста, ознакомьтесь с <a href="{rules_url}">правилами</a> чата.',
    es: '👋 ¡Bienvenido, {name}!\nPor favor, lee las <a href="{rules_url}">reglas del chat</a>.',
  },
  'settings.warnings.title': { en: '⚠️ Warning system', ru: '⚠️ Система предупреждений', es: '⚠️ Sistema de advertencias' },
  'settings.warnings.subtitle': {
    en: 'When a user reaches the warning limit, the bot automatically applies the punishment and resets the counter.',
    ru: 'Когда пользователь набирает максимум предупреждений, бот автоматически применяет наказание и сбрасывает счётчик.',
    es: 'Cuando un usuario alcanza el límite de advertencias, el bot aplica automáticamente el castigo y reinicia el contador.',
  },
  'settings.warnings.max.label': { en: 'Maximum warnings', ru: 'Максимум предупреждений', es: 'Máximo de advertencias' },
  'settings.warnings.max.hint': { en: 'Punishment is applied after this number', ru: 'После этого числа — наказание', es: 'Tras este número se aplica el castigo' },
  'settings.warnings.action.label': { en: 'Punishment at limit', ru: 'Наказание при лимите', es: 'Castigo al alcanzar el límite' },
  'settings.warnings.expire.label': { en: 'Warning lifetime', ru: 'Срок действия предупреждений', es: 'Vigencia de las advertencias' },
  'settings.warnings.expire.hint': { en: 'How many days until a warning expires', ru: 'Через сколько дней предупреждение сгорает', es: 'En cuántos días caduca una advertencia' },
};
