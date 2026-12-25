import { registerBanCommands } from './ban-commands.ts';
import { registerMuteCommands } from './mute-commands.ts';

export function registerPunishCommands(bot: AsbBotRegistrar) {
  registerBanCommands(bot);
  registerMuteCommands(bot);
}
