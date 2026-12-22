import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const comp = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'components', name)).href;

const adsApi = await import(comp('ads/adsApi.js'));
const adsFormat = await import(comp('ads/adsFormat.js'));
const systemApi = await import(comp('admin/systemApi.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('UI API clients and ad formatting helpers', async () => {
  const calls = [];
  let response = { ok: true, data: { ok: true, ads: [{ id: 'a1' }] } };
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (response.networkError) throw new Error('network');
    return {
      ok: response.ok,
      status: response.ok ? 200 : 400,
      json: async () => response.data,
    };
  };

  let r = await adsApi.fetchAds('-100');
  check('adsApi: fetchAds', r.ok && r.data.ads[0].id === 'a1' && calls[0].url === '/api/admin/ads?chatId=-100');
  r = await adsApi.saveAdRequest({ id: '', text: 'hi', schedType: 'daily', schedTime: '12:00', timezone: 'UTC', schedDays: [], schedInterval: 24 }, '-100');
  check('adsApi: create uses POST', r.ok && calls[1].options.method === 'POST' && JSON.parse(calls[1].options.body).text === 'hi');
  r = await adsApi.saveAdRequest({ id: 'a1', text: 'hi2', schedType: 'daily', schedTime: '12:00', timezone: 'UTC', schedDays: [], schedInterval: 24 }, '-100');
  check('adsApi: update uses PUT', r.ok && calls[2].options.method === 'PUT' && JSON.parse(calls[2].options.body).id === 'a1');
  r = await adsApi.toggleAdRequest({ id: 'a1', enabled: true, schedule: { type: 'daily', time: '12:00', timezone: 'UTC' } }, '-100');
  check('adsApi: toggle disables ad', r.ok && JSON.parse(calls[3].options.body).enabled === false);
  r = await adsApi.sendAdRequest('-100', 'a1');
  check('adsApi: sendAd', r.ok && calls[4].url === '/api/admin/ads/send');
  r = await adsApi.deleteAdRequest('-100', 'a1');
  check('adsApi: deleteAd', r.ok && calls[5].options.method === 'DELETE' && calls[5].url.includes('id=a1'));

  response = { ok: false, data: { ok: false, error: 'busy' } };
  r = await adsApi.sendAdRequest('-100', 'a1');
  check('adsApi: error response propagated', !r.ok && !r.network && r.data.error === 'busy');
  response = { networkError: true };
  r = await adsApi.fetchAds('-100');
  check('adsApi: network error flagged', !r.ok && r.network === true);

  // adsFormat helpers
  const draft = adsFormat.makeDraft({ id: 'x', text: 't', schedule: { type: 'weekly', days: [1, 3], time: '09:00', timezone: 'UTC' } });
  check('adsFormat: makeDraft', draft.id === 'x' && draft.schedType === 'weekly' && draft.schedDays.length === 2);
  const payload = adsFormat.draftToPayload(draft, '-100');
  check('adsFormat: draftToPayload', payload.chatId === '-100' && payload.schedule.days.length === 2);
  check('adsFormat: adStatus error', adsFormat.adStatus({ enabled: true, lastError: 'x' }).tone === 'danger');
  check('adsFormat: adStatus sent once', adsFormat.adStatus({ enabled: false, schedule: { type: 'once' }, sentCount: 1 }).label === 'Отправлен');

  // systemApi
  calls.length = 0;
  response = { ok: true, data: { ok: true, system: { bot: {} } } };
  r = await systemApi.fetchSystem();
  check('systemApi: fetchSystem', r.ok && calls[0].url === '/api/admin/system');
  r = await systemApi.putSystem({ appUrl: 'https://x' });
  check('systemApi: putSystem', r.ok && calls[1].options.method === 'PUT' && JSON.parse(calls[1].options.body).appUrl === 'https://x');
  r = await systemApi.applyWebhookRequest();
  check('systemApi: applyWebhookRequest', r.ok && calls[2].options.method === 'POST' && calls[2].url === '/api/admin/system/webhook');
  response = { networkError: true };
  r = await systemApi.fetchSystem();
  check('systemApi: network error flagged', !r.ok && r.network === true && r.status === 0);

  console.log(fails ? `\n${fails} FAILED` : '\nALL UI API TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
