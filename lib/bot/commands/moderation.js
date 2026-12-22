import { registerPunishCommands } from './punish.js';
import { registerMessageActionCommands } from './message-actions.js';

export function registerModerationCommands(bot) {
  registerPunishCommands(bot);
  registerMessageActionCommands(bot);
}
