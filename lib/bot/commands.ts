import type { AsbBotRegistrar } from '@/types/domain.ts';
import { registerGeneralCommands } from './commands/general.ts';
import { registerWarningCommands } from './commands/warnings.ts';
import { registerModerationCommands } from './commands/moderation.ts';

/** Регистрирует все команды бота (справка, информация, предупреждения, модерация). */
/** @param {AsbBotRegistrar} bot */
export function registerCommands(bot: AsbBotRegistrar): void {
  registerGeneralCommands(bot);
  registerWarningCommands(bot);
  registerModerationCommands(bot);
}
