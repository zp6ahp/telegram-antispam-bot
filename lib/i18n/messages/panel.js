/* Словарь интерфейса админ-панели: агрегатор доменных словарей. */
import app from './panel/app.js';
import auth from './panel/auth.js';
import shell from './panel/shell.js';
import overview from './panel/overview.js';
import settings from './panel/settings.js';
import system from './panel/system.js';
import ads from './panel/ads.js';

export default {
  ...app,
  ...auth,
  ...shell,
  ...overview,
  ...settings,
  ...system,
  ...ads,
};
