import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const comp = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'components', name)).href;

const adsApi = await import(comp('ads/adsApi.js'));
const adsFormat = await import(comp('ads/adsFormat.js'));
const adsSerialize = await import(comp('ads/adsSerialize.js'));
const formatText = await import(comp('ads/formatText.js'));
const adminConstants = await import(comp('admin/constants.js'));
const systemDraft = await import(comp('admin/systemDraft.js'));
const systemShared = await import(comp('system/shared.js'));
const setupValidation = await import(comp('setup/setupValidation.js'));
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
  check('adsApi: sendAd', r.ok && calls[4].url === '/api/admin/ads/send' && !JSON.parse(calls[4].options.body).force);
  r = await adsApi.sendAdRequest('-100', 'a1', { force: true });
  check('adsApi: sendAd force flag', r.ok && JSON.parse(calls[5].options.body).force === true);
  r = await adsApi.deleteAdRequest('-100', 'a1');
  check('adsApi: deleteAd', r.ok && calls[6].options.method === 'DELETE' && calls[6].url.includes('id=a1'));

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

  // adsFormat / adsSerialize / constants / shared helpers
  check('adsSerialize: localTimezone fallback', typeof adsSerialize.localTimezone() === 'string' && adsSerialize.localTimezone().length > 0);
  check('adsFormat: describeSchedule variants', /Расписание не задано/.test(adsFormat.describeSchedule(null)) && /Разово:/.test(adsFormat.describeSchedule({ type: 'once', runAt: Date.now() })) && /Ежедневно/.test(adsFormat.describeSchedule({ type: 'daily', time: '12:00', timezone: 'UTC' })) && /По дням: Пн/.test(adsFormat.describeSchedule({ type: 'weekly', days: [1], time: '10:00', timezone: 'UTC' })) && /Каждые 6 ч/.test(adsFormat.describeSchedule({ type: 'interval', intervalHours: 6 })));
  check('adsFormat: formatDateTime empty/date', adsFormat.formatDateTime(0) === '—' && adsFormat.formatDateTime(Date.now()).length > 0);
  const draftWithOnce = adsSerialize.makeDraft({ id: 'o1', text: 'x', schedule: { type: 'once', runAt: Date.now() + 3600000, timezone: 'UTC' } });
  check('adsSerialize: makeDraft once payload', draftWithOnce.schedType === 'once' && /^\d{4}-\d{2}-\d{2}T/.test(draftWithOnce.schedRunAtLocal) && adsSerialize.draftToPayload(draftWithOnce, '-1').schedule.runAt > 0);
  check('adsSerialize: adToPayload overrides', adsSerialize.adToPayload({ id: 'a', name: 'n', schedule: { type: 'daily' } }, '-1', { enabled: false }).enabled === false);
  const draftSys = adminConstants.makeSysDraft({ adminIds: [1, 2], appUrlPanel: 'https://x' });
  check('admin constants: makeSysDraft', draftSys.adminIds === '1\n2' && draftSys.appUrl === 'https://x' && adminConstants.makeSysDraft(null).adminIds === '');
  check('systemDraft: secret/edits detection', systemDraft.hasSecretDraft({ botToken: 'x' }) === true && systemDraft.hasSecretDraft({}) === false && systemDraft.hasSystemDraftEdits({ adminIds: '1', appUrl: '' }, { adminIds: [1], appUrlPanel: '' }) === false && systemDraft.hasSystemDraftEdits({ adminIds: '2', appUrl: '' }, { adminIds: [1], appUrlPanel: '' }) === true && systemDraft.hasSystemDraftEdits(null, null) === false);
  const sysPayload = systemDraft.buildSystemPayload({ adminIds: '1', appUrl: 'https://x', botToken: ' tok ', webhookSecret: '', setupSecret: ' s ', casApiKey: '  ', newPassword: 'password123' });
  check('systemDraft: payload trims and omits empty secrets', sysPayload.botToken === 'tok' && sysPayload.setupSecret === 's' && !('webhookSecret' in sysPayload) && !('casApiKey' in sysPayload) && sysPayload.newPassword === 'password123', JSON.stringify(sysPayload));
  const secret = adminConstants.randomSecretHex();
  check('admin constants: randomSecretHex 48 hex chars', /^[0-9a-f]{48}$/.test(secret));
  check('system shared: sourceLabel/formatAgo', systemShared.sourceLabel('panel') === 'сохранён в панели' && systemShared.sourceLabel('unknown') === 'не задан' && systemShared.formatAgo(1000) === 'только что' && /сек назад/.test(systemShared.formatAgo(10000)) && /мин назад/.test(systemShared.formatAgo(120000)) && /ч /.test(systemShared.formatAgo(7200000)) && /дн назад/.test(systemShared.formatAgo(3 * 86400000)));

  // formatText helpers
  const state = formatText.getFormatState({ value: '<b>hi</b>', start: 0, end: 9 });
  check('formatText: getFormatState selected bold', state.b === true && state.i === false);
  const stateAround = formatText.getFormatState({ value: '<i>hi</i>', start: 3, end: 5 });
  check('formatText: getFormatState around selection', stateAround.i === true);
  const stateLink = formatText.getFormatState({ value: '<a href="https://x">hi</a>', start: 20, end: 22 });
  check('formatText: getFormatState link', stateLink.link === true);
  const fmt = formatText.FORMATS[0];
  let applied = formatText.applyFormatToValue({ value: 'hello', start: 0, end: 5, fmt });
  check('formatText: apply wrap', applied.nextValue === '<b>hello</b>' && applied.selStart === 3 && applied.selEnd === 8);
  applied = formatText.applyFormatToValue({ value: '<b>hello</b>', start: 0, end: 12, fmt });
  check('formatText: apply unwrap selected', applied.nextValue === 'hello' && applied.selStart === 0 && applied.selEnd === 5);
  applied = formatText.applyFormatToValue({ value: '<b>hello</b>', start: 3, end: 8, fmt });
  check('formatText: apply unwrap around', applied.nextValue === 'hello' && applied.selStart === 0 && applied.selEnd === 5);
  applied = formatText.applyFormatToValue({ value: '', start: 0, end: 0, fmt });
  check('formatText: apply placeholder', applied.nextValue === '<b>жирный текст</b>');
  let linked = formatText.applyLinkToValue({ value: 'site', start: 0, end: 4, url: 'https://ex.com/"q"' });
  check('formatText: apply link wrap + quote escape', linked.nextValue === '<a href="https://ex.com/&quot;q&quot;">site</a>' && linked.selStart === linked.nextValue.indexOf('site') && linked.selEnd === linked.selStart + 4);
  linked = formatText.applyLinkToValue({ value: '<a href="https://x">site</a>', start: 0, end: 28, url: '' });
  check('formatText: apply link unwrap selected', linked.nextValue === 'site' && linked.selEnd === 4);
  linked = formatText.applyLinkToValue({ value: '<a href="https://x">site</a>', start: 20, end: 24, url: '' });
  check('formatText: apply link unwrap around', linked.nextValue === 'site' && linked.selStart === 0 && linked.selEnd === 4);
  linked = formatText.applyLinkToValue({ value: '', start: 0, end: 0, url: 'https://x' });
  check('formatText: apply link placeholder', linked.nextValue === '<a href="https://x">текст ссылки</a>');

  // setupValidation helpers
  check('setupValidation: short password', setupValidation.validateSetupForm({ password: 'short', confirm: 'short', setupCode: '2468', setupCodeConfigured: true }).ok === false);
  check('setupValidation: mismatched passwords', /не совпадают/.test(setupValidation.validateSetupForm({ password: 'password123', confirm: 'password124', setupCode: '2468', setupCodeConfigured: true }).error || ''));
  check('setupValidation: code not configured', /не настроен/.test(setupValidation.validateSetupForm({ password: 'password123', confirm: 'password123', setupCode: '2468', setupCodeConfigured: false }).error || ''));
  check('setupValidation: empty setup code', /Введите код/.test(setupValidation.validateSetupForm({ password: 'password123', confirm: 'password123', setupCode: '  ', setupCodeConfigured: true }).error || ''));
  check('setupValidation: valid form', setupValidation.validateSetupForm({ password: 'password123', confirm: 'password123', setupCode: '2468', setupCodeConfigured: true }).ok === true);
  const setupPayload = setupValidation.buildSetupPayload({ password: 'p', adminIds: '1', botToken: 't', setupCode: 'c' });
  check('setupValidation: payload builder', setupPayload.password === 'p' && setupPayload.adminIds === '1' && setupPayload.botToken === 't' && setupPayload.setupCode === 'c', JSON.stringify(setupPayload));

  console.log(fails ? `\n${fails} FAILED` : '\nALL UI API TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
