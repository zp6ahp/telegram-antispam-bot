import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('features suite', async () => {
  process.env.BOT_TOKEN = '123:test';
  process.env.CAS_API_KEY = 'cas-key-123456';
  const ROOT = pathToFileURL(path.resolve(ROOT_DIR, 'lib') + '/').href;
  const { sanitizeSettings } = await import(ROOT + 'settings.js');
  const store = await import(ROOT + 'store.js');
  const spamdb = await import(ROOT + 'spamdb.js');
  const sandbox = await import(ROOT + 'sandbox.js');

  let fails = 0;
  const check = (name, cond, extra = '') => {
    console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
    if (!cond) fails++;
  };
  const jsonRes = (obj, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });

  const base = sanitizeSettings({});
  check('defaults spamDb/sandbox/blockChannelSenders', base.spamDb.enabled === true && base.spamDb.lols === true && base.spamDb.cas === true && base.sandbox.enabled === true && base.sandbox.messagesToTrust === 3 && base.sandbox.maxMessageLength === 300 && base.forwards.blockChannelSenders === true);
  const custom = sanitizeSettings({ spamDb: { action: 'hack', cacheMinutes: 999, cas: 'false' }, sandbox: { messagesToTrust: 0, maxMessageLength: 5, action: 'nope' } });
  check('sanitize clamps', custom.spamDb.action === 'ban' && custom.spamDb.cacheMinutes === 60 && custom.spamDb.cas === false && custom.sandbox.messagesToTrust === 1 && custom.sandbox.maxMessageLength === 50 && custom.sandbox.action === 'delete', JSON.stringify({ spamDb: custom.spamDb, sandbox: custom.sandbox }));

  // ---- spamdb ----
  let calls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('api.lols.bot')) {
      if (u.includes('id=555')) return jsonRes({ ok: true, user_id: 555, banned: true });
      if (u.includes('id=556')) return jsonRes({ ok: true, user_id: 556, banned: false });
      if (u.includes('id=559')) return jsonRes({ ok: true, user_id: 559, scammer: true });
      return jsonRes({ ok: true, user_id: 0, banned: false });
    }
    if (u.includes('api.cas.chat')) {
      if (u.includes('user_id=555')) return jsonRes({ ok: true, result: { offender: true } });
      if (u.includes('user_id=558')) return jsonRes({ ok: true, result: { offender: false } });
      if (u.includes('user_id=560')) return jsonRes({ ok: true, result: true });
      return jsonRes({ ok: true, result: {} });
    }
    throw new Error('unexpected url');
  };

  let r = await spamdb.checkSpamDb(555, base);
  check('spamdb hit (LOLS+CAS parallel) source LOLS', r.hit === true && r.source === 'LOLS' && calls.length === 2, JSON.stringify({ r, calls }));
  check('spamdb caches hit', (await spamdb.checkSpamDb(555, base)).cached === true && calls.length === 2);
  r = await spamdb.checkSpamDb(556, base);
  check('spamdb negative cached', r.hit === false && calls.length === 4);
  check('spamdb negative cache reused', (await spamdb.checkSpamDb(556, base)).hit === false && calls.length === 4);

  calls = [];
  r = await spamdb.checkSpamDb(558, { ...base, spamDb: { ...base.spamDb, lols: false } });
  check('CAS only: offender false -> hit false, api_key sent', r.hit === false && calls.length === 1 && calls[0].includes('api_key=cas-key-123456'), JSON.stringify({ r, calls }));
  calls = [];
  r = await spamdb.checkSpamDb(560, { ...base, spamDb: { ...base.spamDb, lols: false } });
  check('CAS result:true -> hit', r.hit === true && r.source === 'CAS', JSON.stringify(r));
  calls = [];
  r = await spamdb.checkSpamDb(559, { ...base, spamDb: { ...base.spamDb, cas: false } });
  check('LOLS scammer:true -> hit', r.hit === true && r.source === 'LOLS' && calls.length === 1, JSON.stringify({ r, calls }));

  // no CAS key -> skip CAS
  process.env.CAS_API_KEY = '';
  calls = [];
  r = await spamdb.checkSpamDb(561, base);
  check('CAS skipped without key, LOLS still called', r.hit === false && calls.length === 1 && calls[0].includes('api.lols.bot'), JSON.stringify({ r, calls }));
  process.env.CAS_API_KEY = 'cas-key-123456';

  // fail-open on network errors + short failure cache
  calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push(String(url)); throw new Error('network down'); };
  r = await spamdb.checkSpamDb(562, base);
  check('network errors fail-open', r.hit === false && r.error === 'unavailable' && calls.length === 2, JSON.stringify({ r, calls }));
  r = await spamdb.checkSpamDb(562, base);
  check('failure cached briefly (no repeat calls)', r.hit === false && calls.length === 2, JSON.stringify({ r, calls }));
  // CAS redirect (invalid key) handled as error, fail-open
  globalThis.fetch = async (url) => { calls.push(String(url)); return jsonRes({}, 302); };
  calls = [];
  r = await spamdb.checkSpamDb(563, { ...base, spamDb: { ...base.spamDb, lols: false } });
  check('CAS redirect -> fail-open', r.hit === false && r.error === 'unavailable', JSON.stringify(r));
  globalThis.fetch = origFetch;

  // disabled
  r = await spamdb.checkSpamDb(564, { ...base, spamDb: { ...base.spamDb, enabled: false } });
  check('disabled spamDb returns disabled', r.hit === false && r.disabled === true);

  // ---- sandbox analysis ----
  const sbSettings = base;
  check('sandbox clean message', sandbox.analyzeSandboxMessage({ text: 'Привет, как дела?' }, sbSettings).hit === false);
  check('sandbox plain link text', sandbox.analyzeSandboxMessage({ text: 'Смотри https://spam.example' }, sbSettings).hit === true);
  check('sandbox youtube link also blocked for newbie', sandbox.analyzeSandboxMessage({ text: 'youtube.com/watch?v=1' }, sbSettings).hit === true);
  check('sandbox @username text', sandbox.analyzeSandboxMessage({ text: 'пиши @spammer_bot' }, sbSettings).hit === true);
  check('sandbox entity url', sandbox.analyzeSandboxMessage({ text: 'тут', entities: [{ type: 'url' }] }, sbSettings).hit === true);
  check('sandbox entity text_link', sandbox.analyzeSandboxMessage({ text: 'жми', entities: [{ type: 'text_link', url: 'https://x' }] }, sbSettings).hit === true);
  check('sandbox entity mention', sandbox.analyzeSandboxMessage({ text: 'привет', entities: [{ type: 'mention' }] }, sbSettings).hit === true);
  check('sandbox entity custom_emoji', sandbox.analyzeSandboxMessage({ text: 'привет', entities: [{ type: 'custom_emoji', custom_emoji_id: '1' }] }, sbSettings).hit === true);
  check('sandbox caption entities', sandbox.analyzeSandboxMessage({ caption: 'фото', caption_entities: [{ type: 'url' }], photo: [{ file_id: 'p' }] }, sbSettings).hit === true);
  check('sandbox forward blocked', sandbox.analyzeSandboxMessage({ text: 'привет', forward_origin: { type: 'channel' } }, sbSettings).hit === true);
  check('sandbox long message blocked', sandbox.analyzeSandboxMessage({ text: 'а'.repeat(301) }, sbSettings).hit === true);
  check('sandbox 300 chars allowed', sandbox.analyzeSandboxMessage({ text: 'а'.repeat(300) }, sbSettings).hit === false);
  check('sandbox voice blocked', sandbox.analyzeSandboxMessage({ text: 'голос', voice: { file_id: 'v' } }, sbSettings).hit === true);
  check('sandbox video_note blocked', sandbox.analyzeSandboxMessage({ video_note: { file_id: 'v' } }, sbSettings).hit === true);
  check('sandbox contact blocked', sandbox.analyzeSandboxMessage({ contact: { phone_number: '1' } }, sbSettings).hit === true);
  check('sandbox photo blocked', sandbox.analyzeSandboxMessage({ caption: 'мое фото', photo: [{ file_id: 'p' }] }, sbSettings).hit === true);
    check('bio respects stopWords.enabled=false', sandbox.analyzeBio('Реклама https://spam.example промокод', { ...sbSettings, stopWords: { ...sbSettings.stopWords, enabled: false } }).hit === false);
  const relaxed = sanitizeSettings({ sandbox: { blockLinksMentions: false, blockForwards: false, blockMedia: false, maxMessageLength: 4000 } });
  check('sandbox relaxed allows links/forward/voice/long', sandbox.analyzeSandboxMessage({ text: 'https://x.example ' + 'а'.repeat(500), forward_origin: { type: 'chat' }, voice: { file_id: 'v' } }, relaxed).hit === false);

  // bio
  check('bio link+stopword -> hit', sandbox.analyzeBio('Реклама https://spam.example промокод', sbSettings).hit === true);
  check('bio @username+stopword -> hit', sandbox.analyzeBio('@spam_bot лучшее казино', sbSettings).hit === true);
  check('bio link without stopword -> no hit', sandbox.analyzeBio('Мой сайт https://myblog.example', sbSettings).hit === false);
  check('bio plain text -> no hit', sandbox.analyzeBio('Люблю котиков и программирование', sbSettings).hit === false);

  // ---- trust helpers with mocked Telegram API ----
  const api = {
    getChatMember: async (chatId, userId) => {
      if (Number(userId) === 1) return { status: 'administrator', user: { id: 1, is_bot: false, first_name: 'Admin' } };
      return { status: 'member', user: { id: userId, is_bot: false, first_name: 'U' } };
    },
  };
  globalThis.__asbApi = api;
  globalThis.__asbApiToken = '123:test';
  const rec = await sandbox.startTrustForNewMember(-100500, { id: 777, is_bot: false, first_name: 'New' }, base);
  check('trust started for newbie', rec && rec.count === 0 && rec.trusted === false && rec.bioChecked === false);
  check('trust record stored', (await sandbox.getTrust(-100500, 777))?.trusted === false);
  check('trust skipped for chat admin', (await sandbox.startTrustForNewMember(-100500, { id: 1, is_bot: false }, base)) === null);
  check('trust skipped when sandbox disabled', (await sandbox.startTrustForNewMember(-100500, { id: 778, is_bot: false }, { ...base, sandbox: { ...base.sandbox, enabled: false } })) === null);
  check('trust skipped for trustedUsers', (await sandbox.startTrustForNewMember(-100500, { id: 779, is_bot: false }, { ...base, trustedUsers: ['779'] })) === null);
  check('trust not duplicated', (await sandbox.startTrustForNewMember(-100500, { id: 777, is_bot: false }, base))?.createdAt === rec.createdAt);

  console.log(fails ? `\n${fails} FAILED` : '\nALL FEATURE TESTS PASSED');
    assert.equal(fails, 0, `${fails} checks failed`);});
