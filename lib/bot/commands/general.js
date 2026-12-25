import { registerHelpCommands } from './help.js';
import { registerInfoCommands } from './info.js';
import { registerReportCommands } from './reports.js';

export function registerGeneralCommands(/** @type {any} */ bot) {
  registerHelpCommands(bot);
  registerInfoCommands(bot);
  registerReportCommands(bot);
}
