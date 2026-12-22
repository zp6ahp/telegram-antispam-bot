import { registerBanCommands } from './ban-commands.js';
import { registerMuteCommands } from './mute-commands.js';

export function registerPunishCommands(bot) {
  registerBanCommands(bot);
  registerMuteCommands(bot);
}
