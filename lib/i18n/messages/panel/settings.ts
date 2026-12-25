/* Словарь настроек чата: агрегатор доменных словарей. */
import stop from './settings/stop.ts';
import newbies from './settings/newbies.ts';
import rules from './settings/rules.ts';

export default {
  ...stop,
  ...newbies,
  ...rules,
};
