import type { AsbBotRegistrar } from '@/types/domain.ts';
import { registerHelpCommands } from './help.ts';
import { registerInfoCommands } from './info.ts';
import { registerReportCommands } from './reports.ts';

export function registerGeneralCommands(bot: AsbBotRegistrar) {
  registerHelpCommands(bot);
  registerInfoCommands(bot);
  registerReportCommands(bot);
}
