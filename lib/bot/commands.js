import { registerGeneralCommands } from './commands/general.js';
import { registerWarningCommands } from './commands/warnings.js';
import { registerModerationCommands } from './commands/moderation.js';

/** Регистрирует все команды бота (справка, информация, предупреждения, модерация). */
export function registerCommands(/** @type {any} */ bot) {
  registerGeneralCommands(bot);
  registerWarningCommands(bot);
  registerModerationCommands(bot);
}
