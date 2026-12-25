import { registerBanCommands } from './ban-commands.js';
import { registerMuteCommands } from './mute-commands.js';

export function registerPunishCommands(/** @type {any} */ bot) {
  registerBanCommands(bot);
  registerMuteCommands(bot);
}
