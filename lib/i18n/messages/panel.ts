/* Словарь интерфейса админ-панели: агрегатор доменных словарей. */
import app from './panel/app.ts';
import auth from './panel/auth.ts';
import shell from './panel/shell.ts';
import overview from './panel/overview.ts';
import settings from './panel/settings.ts';
import system from './panel/system.ts';
import ads from './panel/ads.ts';

export default {
  ...app,
  ...auth,
  ...shell,
  ...overview,
  ...settings,
  ...system,
  ...ads,
};
