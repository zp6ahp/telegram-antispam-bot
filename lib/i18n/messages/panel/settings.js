/* Словарь настроек чата: агрегатор доменных словарей. */
import stop from './settings/stop.js';
import newbies from './settings/newbies.js';
import rules from './settings/rules.js';

export default {
  ...stop,
  ...newbies,
  ...rules,
};
