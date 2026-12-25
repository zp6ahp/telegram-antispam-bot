import type { AsbBotRegistrar } from '@/types/domain.ts';
import { registerPunishCommands } from './punish.ts';
import { registerMessageActionCommands } from './message-actions.ts';

export function registerModerationCommands(bot: AsbBotRegistrar) {
  registerPunishCommands(bot);
  registerMessageActionCommands(bot);
}
