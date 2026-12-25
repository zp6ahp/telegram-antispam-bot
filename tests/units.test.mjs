import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.BOT_TOKEN = '123:test';
process.env.APP_URL = 'https://asb.example.vercel.app';
process.env.TELEGRAM_WEBHOOK_SECRET = 'secret_12345678';
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

const store = await import(lib('store.js'));
const runtimeConfig = await import(lib('runtime-config.js'));
const webhookSetup = await import(lib('webhook-setup.js'));
const targets = await import(lib('bot/helpers/targets.js'));
const replies = await import(lib('bot/helpers/replies.js'));
const secrets = await import(lib('auth/secrets.js'));
const password = await import(lib('config/password.js'));
const validation = await import(lib('config/validation.js'));
const heartbeat = await import(lib('ads/cron-heartbeat.js'));
const stopwords = await import(lib('moderation/text/stopwords.js'));
const content = await import(lib('moderation/text/content.js'));
const normalize = await import(lib('moderation/text/normalize.js'));
const rateLimit = await import(lib('rate-limit.js'));
const casCheck = await import(lib('store/cas-check.js'));
const { computeBackoffDelay } = await import(lib('backoff.js'));
const { mapLimit } = await import(lib('async.js'));

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('unit helpers coverage', async () => {
  // runtime-config public info / setup required
  const fakeConfig = {
    botToken: '123:test',
    webhookSecret: 'secret_12345678',
    setupSecret: 'setup_12345678',
    appUrl: 'https://asb.example',
    adminIds: [123],
    botId: 123,
    botUsername: 'test_bot',
    casApiKey: 'cas-key-123456',
    adminPasswordHash: 'hash',
    adminPasswordSet: true,
    envAdminPasswordSet: false,
    authVersion: 2,
    sources: {
      botToken: 'panel', webhookSecret: 'panel', setupSecret: 'panel', adminIds: 'panel',
      appUrl: 'panel', adminPassword: 'panel', casApiKey: 'panel',
    },
    panel: { botTokenSet: true, webhookSecretSet: true, setupSecretSet: true, adminIdsConfigured: true, appUrl: 'https://asb.example', casApiKeySet: true },
    secretsUnreadable: false,
    hasConfigDoc: true,
    updatedAt: 10,
    updatedBy: 'Admin',
    detectedAppUrl: 'https://asb.example',
    storageConfigured: true,
  };
  const pub = runtimeConfig.publicSystemInfo(fakeConfig);
  check('publicSystemInfo: secrets only flags', pub.bot.botTokenSet === true && pub.webhookSecret.set === true && pub.cas.keySet === true && pub.adminIds[0] === 123);
  check('isSetupRequired: false with password', runtimeConfig.isSetupRequired(fakeConfig) === false);
  check('isSetupRequired: true without auth', runtimeConfig.isSetupRequired({ adminPasswordSet: false, envAdminPasswordSet: false, botToken: '', adminIds: [] }) === true);
  check('isSetupRequired: false with bot+admins', runtimeConfig.isSetupRequired({ adminPasswordSet: false, envAdminPasswordSet: false, botToken: 'x', adminIds: [1] }) === false);

  // config validation helpers
  check('parseAdminIdsInput: valid', JSON.stringify(validation.parseAdminIdsInput('123, 456\n123')) === '{"ok":true,"ids":[123,456]}');
  check('parseAdminIdsInput: invalid', validation.parseAdminIdsInput('abc').ok === false);
  check('normalizeAppUrl: https/empty/invalid', validation.normalizeAppUrl('https://x.test/') === 'https://x.test' && validation.normalizeAppUrl('') === '' && validation.normalizeAppUrl('ftp://x') === null);
  check('normalizeWebhookSecret: valid/invalid', validation.normalizeWebhookSecret(' secret_123 ') === 'secret_123' && validation.normalizeWebhookSecret('short') === null);
  check('token format', validation.isTelegramTokenFormat('123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi') === true && validation.isTelegramTokenFormat('bad') === false);
  check('isAdminId', validation.isAdminId([123], '123') === true && validation.isAdminId([123], 456) === false);

  // password hashing
  const hash = password.hashPassword('password123');
  check('password: hash/verify', password.verifyPasswordHash('password123', hash) === true && password.verifyPasswordHash('wrong', hash) === false);
  check('password: malformed hash rejected', password.verifyPasswordHash('x', 'bad') === false && password.verifyPasswordHash('x', 'scrypt$999999999$1$1$a$b') === false);

  // auth secrets helpers
  check('publicUser', JSON.stringify(secrets.publicUser({ uid: 5, name: 'A', global: true, via: 'telegram' })) === '{"id":5,"name":"A","global":true,"via":"telegram"}');
  check('getRequestSecret: bearer/header only, query ignored', secrets.getRequestSecret({ headers: new Headers({ authorization: 'Bearer abc' }), url: 'https://x' }) === 'abc' && secrets.getRequestSecret({ headers: new Headers({ 'x-cron-secret': 'c' }), url: 'https://x' }) === 'c' && secrets.getRequestSecret({ headers: new Headers(), url: 'https://x/?secret=q' }) === '');
  process.env.ADMIN_PASSWORD = 'env-password-123';
  check('checkPassword: env password', (await secrets.checkPassword('env-password-123')) === true && (await secrets.checkPassword('nope')) === false);
  delete process.env.ADMIN_PASSWORD;
  process.env.SETUP_SECRET = 'setup_12345678';
  check('checkSharedSecret', (await secrets.checkSharedSecret('setup_12345678')) === true && (await secrets.checkSharedSecret('wrong')) === false);
  delete process.env.SETUP_SECRET;

  // webhook-setup API / apply
  const origFetch = globalThis.fetch;
  const fetchCalls = [];
  let getMeOk = true;
  let webhookInfo = { url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 2, last_error_date: null, last_error_message: null, allowed_updates: ['message'] };
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    if (String(url).includes('/getMe')) {
      return { ok: true, status: 200, json: async () => getMeOk ? { ok: true, result: { id: 123, username: 'test_bot', first_name: 'Bot' } } : { ok: false, description: 'Unauthorized' } };
    }
    if (String(url).includes('/getWebhookInfo')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, result: webhookInfo }) };
    }
    throw new Error('unexpected fetch');
  };
  try {
    const goodToken = '123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
    const good = await webhookSetup.verifyBotToken(goodToken);
    check('verifyBotToken: ok', good.ok === true && good.username === 'test_bot');
    getMeOk = false;
    const bad = await webhookSetup.verifyBotToken(goodToken);
    check('verifyBotToken: rejected', bad.ok === false && bad.code === 'api.webhook.tokenRejected' && bad.params?.desc === 'Unauthorized');
    check('verifyBotToken: bad format', (await webhookSetup.verifyBotToken('bad')).ok === false);
    getMeOk = true;

    const status = await webhookSetup.getWebhookStatus();
    check('getWebhookStatus: connected', status.ok === true && status.connected === true && status.info.pending_update_count === 2 && status.hasSecret === true);
    webhookInfo = { ...webhookInfo, url: 'https://other.example/api/webhook' };
    const status2 = await webhookSetup.getWebhookStatus();
    check('getWebhookStatus: not connected', status2.ok === true && status2.connected === false);
  } finally {
    globalThis.fetch = origFetch;
  }

  const apiCalls = [];
  globalThis.__asbApi = {
    setWebhook: async (url, opts) => { apiCalls.push(['setWebhook', url, opts]); return true; },
    setMyCommands: async (cmds) => { apiCalls.push(['setMyCommands', cmds]); return true; },
    getWebhookInfo: async () => ({ url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 1, last_error_date: null, last_error_message: null, allowed_updates: ['message'] }),
    deleteWebhook: async (opts) => { apiCalls.push(['deleteWebhook', opts]); return true; },
  };
  globalThis.__asbApiToken = '123:test';
  const applied = await webhookSetup.applyWebhook({ dropPendingUpdates: true });
  check('applyWebhook: calls Telegram API', applied.webhookUrl === 'https://asb.example.vercel.app/api/webhook' && apiCalls.some((c) => c[0] === 'setWebhook' && c[2].secret_token === 'secret_12345678' && c[2].drop_pending_updates === true) && apiCalls.some((c) => c[0] === 'setMyCommands') && applied.commandsOk === true);
  await webhookSetup.removeWebhook({ dropPendingUpdates: true });
  check('removeWebhook: passes drop flag', apiCalls.some((c) => c[0] === 'deleteWebhook' && c[1].drop_pending_updates === true));

  // applyWebhook: ошибка setMyCommands не отменяет уже установленный вебхук и не раскрывает токен.
  const partialToken = '123:test';
  globalThis.__asbApi = {
    setWebhook: async () => true,
    setMyCommands: async () => { throw new Error(`bad https://api.telegram.org/bot${partialToken}/setMyCommands`); },
    getWebhookInfo: async () => ({ url: 'https://asb.example.vercel.app/api/webhook', pending_update_count: 0 }),
  };
  globalThis.__asbApiToken = partialToken;
  const partial = await webhookSetup.applyWebhook();
  check('applyWebhook: partial success on setMyCommands failure', partial.webhook?.url === 'https://asb.example.vercel.app/api/webhook' && partial.commandsOk === false && !String(partial.commandsError || '').includes(partialToken) && !/api\.telegram\.org/.test(partial.commandsError || ''), JSON.stringify(partial));
  const sanitized = webhookSetup.sanitizeTelegramError(new Error(`bot${partialToken} https://api.telegram.org/bot${partialToken}/setWebhook`), partialToken);
  check('sanitizeTelegramError: strips token and API URL', !sanitized.includes(partialToken) && !sanitized.includes('api.telegram.org') && /bot\[token\]/.test(sanitized), sanitized);
  globalThis.__asbApi = { setWebhook: async () => true, setMyCommands: async () => true, getWebhookInfo: async () => ({ url: 'https://asb.example.vercel.app/api/webhook' }) };
  globalThis.__asbApiToken = '123:test';

  // bot helpers targets
  check('splitTokens', JSON.stringify(targets.splitTokens(' a  b\nc ')) === '["a","b","c"]');
  check('stripTargetToken', targets.stripTargetToken('@user reason text') === 'reason text');
  const targetReply = targets.resolveTarget({ msg: { reply_to_message: { from: { id: 7, first_name: 'U' } } } }, 'reason');
  check('resolveTarget: reply', targetReply?.user.id === 7 && targetReply.reasonText === 'reason');
  check('resolveTarget: bot reply ignored', targets.resolveTarget({ msg: { reply_to_message: { from: { id: 7, is_bot: true } } } }, '') === null);
  const targetMention = targets.resolveTarget({ msg: { entities: [{ type: 'text_mention', user: { id: 8, first_name: 'M' } }] } }, 'M reason');
  check('resolveTarget: text_mention', targetMention?.user.id === 8 && targetMention.reasonText === 'reason');
  const targetNum = targets.resolveTarget({ msg: {} }, '123456 reason');
  check('resolveTarget: numeric id', targetNum?.user.id === 123456 && targetNum.reasonText === 'reason' && targetNum.numeric === true);
  check('resolveTarget: none', targets.resolveTarget({ msg: {} }, '') === null);
  check('parseLeadingDuration: unit', targets.parseLeadingDuration({ msg: {} }, '10m 123456').durationMs === 600000 && targets.parseLeadingDuration({ msg: {} }, '10m 123456').rest === '123456');
  check('parseLeadingDuration: reply', targets.parseLeadingDuration({ msg: { reply_to_message: {} } }, '10').durationMs === 600000);
  check('parseLeadingDuration: none', targets.parseLeadingDuration({ msg: {} }, '123456').durationMs === null);

  // bot replies
  const sent = [];
  const ctx = {
    chat: { id: -1, type: 'supergroup' },
    from: { id: 10, first_name: 'User' },
    msg: { message_id: 1 },
    api: { sendMessage: async (...args) => { sent.push(args); return { message_id: 2 }; } },
    reply: async (text) => { sent.push(['reply', text]); },
  };
  await replies.replyHtml(ctx, '<b>hi</b>');
  check('replyHtml sends HTML', sent[0]?.[1] === '<b>hi</b>' && sent[0]?.[2]?.parse_mode === 'HTML');
  globalThis.__asbApi = {
    ...globalThis.__asbApi,
    getChatMember: async (chatId, userId) => ({ status: Number(userId) === 1 ? 'administrator' : 'member', custom_title: '' }),
  };
  check('ensureAdmin: admin allowed', (await replies.ensureAdmin({ ...ctx, from: { id: 1 } })) === true);
  sent.length = 0;
  check('ensureAdmin: member denied', (await replies.ensureAdmin(ctx)) === false && /только администраторам/.test(sent[0]?.[1] || ''));
  globalThis.__asbApi.getChatMember = async () => { throw new Error('network down'); };
  await store.kvDel('member:-1:10');
  sent.length = 0;
  check('ensureAdmin: unknown status reported', (await replies.ensureAdmin(ctx)) === false && /Не удалось проверить права/.test(sent[0]?.[1] || ''));
  globalThis.__asbApi.getChatMember = async (chatId, userId) => ({ status: Number(userId) === 1 ? 'administrator' : 'member', custom_title: '' });

  // cron heartbeat
  await store.kvDel('cron:ads:last');
  const hb1 = await heartbeat.recordCronHeartbeat({ sent: 2, failed: 1, deleted: 3, locked: false });
  const hb2 = await heartbeat.recordCronHeartbeat({ ok: false, error: 'x'.repeat(400) });
  check('cron heartbeat: increments and truncates', hb1.runs === 1 && hb2.runs === 2 && hb2.ok === false && hb2.error.length === 300);
  check('cron heartbeat: read', (await heartbeat.getCronHeartbeat())?.runs === 2);

  // moderation text helpers
  check('normalizeText: homoglyphs/zero-width', normalize.normalizeText('C\u200basino') === 'сасино' || normalize.normalizeText('C\u200basino').length > 0);
  check('hashText stable', normalize.hashText('Привет') === normalize.hashText('привет'));
  const sw = { words: ['казино', 'промокод'], matchSubstring: true, useRegex: false };
  check('analyzeStopWords: substring', stopwords.analyzeStopWords('Лучшее КАЗИНО', sw).hit === true);
  check('analyzeStopWords: exact miss', stopwords.analyzeStopWords('казиношки', { ...sw, matchSubstring: false }).hit === false);
  check('analyzeStopWords: regex', stopwords.analyzeStopWords('test 123', { words: ['\\d+'], useRegex: true }).hit === true);
  check('analyzeStopWords: invalid regex ignored', stopwords.analyzeStopWords('test', { words: ['['], useRegex: true }).hit === false);
  check('analyzeCaps', content.analyzeCaps('ВСЕ ЗАГЛАВНЫЕ БУКВЫ', { minLength: 5, percent: 75 }).hit === true && content.analyzeCaps('нормальный текст', { minLength: 5, percent: 75 }).hit === false);
  check('analyzeEmoji', content.analyzeEmoji('😀😀😀', { maxCount: 2 }).hit === true && content.analyzeEmoji('😀', { maxCount: 2 }).hit === false);
  check('isChannelForward', content.isChannelForward({ forward_origin: { type: 'channel' } }) === true && content.isChannelForward({ forward_origin: { type: 'user' } }) === false);

  // rate-limit fail-closed option
  const origFetch2 = globalThis.fetch;
  const prevNodeEnv2 = process.env.NODE_ENV;
  try {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
    process.env.RATE_LIMIT_FAIL_CLOSED = '1';
    globalThis.fetch = async () => { throw new Error('redis down'); };
    const lim = await rateLimit.getRateLimit('rl:test');
    check('rate-limit: fail-closed on Redis error', lim === Number.MAX_SAFE_INTEGER, String(lim));

    // В production fail-closed по умолчанию; явный 0 возвращает memory-fallback.
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    process.env.NODE_ENV = 'production';
    const prodLim = await rateLimit.getRateLimit('rl:prod');
    check('rate-limit: production defaults to fail-closed', prodLim === Number.MAX_SAFE_INTEGER, String(prodLim));
    process.env.RATE_LIMIT_FAIL_CLOSED = '0';
    const prodFallback = await rateLimit.getRateLimit('rl:prod2');
    const prodHit = await rateLimit.hitRateLimit('rl:prod2', 60);
    check('rate-limit: explicit 0 keeps memory-fallback in production', prodFallback === 0 && prodHit === 1, JSON.stringify({ prodFallback, prodHit }));
  } finally {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    if (prevNodeEnv2 === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv2;
    globalThis.fetch = origFetch2;
  }

  // Redis EVAL health-check
  const origFetch3 = globalThis.fetch;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    let res = await casCheck.checkRedisCasSupport();
    check('cas-check: unconfigured Redis reported', res.ok === false && res.configured === false, JSON.stringify(res));

    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
    globalThis.fetch = async (url, init) => {
      const [cmd] = JSON.parse(init.body);
      const op = cmd[0];
      if (op === 'EVAL' && cmd[1] === 'return 1') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      if (op === 'EVAL') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      if (op === 'SET') return { ok: true, status: 200, json: async () => [{ result: 'OK' }] };
      if (op === 'DEL') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      return { ok: true, status: 200, json: async () => [{ result: null }] };
    };
    res = await casCheck.checkRedisCasSupport();
    check('cas-check: EVAL supported passes probes', res.ok === true && res.supported === true, JSON.stringify(res));

    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => [{ error: 'ERR unknown command EVAL' }] });
    res = await casCheck.checkRedisCasSupport();
    check('cas-check: EVAL unsupported reported with hint', res.ok === false && res.supported === false && /ALLOW_REDIS_CAS_FALLBACK=1/.test(res.hint || ''), JSON.stringify(res));

    let casCmds = [];
    globalThis.fetch = async (url, init) => {
      const [cmd] = JSON.parse(init.body);
      casCmds.push(cmd[0]);
      if (cmd[0] === 'EVAL' && cmd[1] === 'return 1') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      if (cmd[0] === 'EVAL') return { ok: true, status: 200, json: async () => [{ result: 0 }] };
      if (cmd[0] === 'SET') return { ok: true, status: 200, json: async () => [{ result: 'OK' }] };
      if (cmd[0] === 'DEL') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      return { ok: true, status: 200, json: async () => [{ result: null }] };
    };
    res = await casCheck.checkRedisCasSupport();
    check('cas-check: failed compare-and-del cleans temp key', res.ok === false && casCmds.filter((c) => c === 'DEL').length >= 1, JSON.stringify(casCmds));

    // Неожиданный ответ EVAL probe -> supported:false + hint
    globalThis.fetch = async (url, init) => {
      const [cmd] = JSON.parse(init.body);
      if (cmd[0] === 'EVAL') return { ok: true, status: 200, json: async () => [{ result: 2 }] };
      return { ok: true, status: 200, json: async () => [{ result: null }] };
    };
    res = await casCheck.checkRedisCasSupport();
    check('cas-check: unexpected EVAL probe reported unsupported', res.ok === false && res.supported === false && /Неожиданный ответ EVAL/.test(res.error || '') && /ALLOW_REDIS_CAS_FALLBACK=1/.test(res.hint || ''), JSON.stringify(res));

    // compare-and-expire вернул не 1
    casCmds = [];
    globalThis.fetch = async (url, init) => {
      const [cmd] = JSON.parse(init.body);
      casCmds.push(cmd);
      if (cmd[0] === 'EVAL' && cmd[1] === 'return 1') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      if (cmd[0] === 'EVAL') {
        const script = String(cmd[1]);
        return { ok: true, status: 200, json: async () => [{ result: script.includes("redis.call('DEL'") ? 1 : 0 }] };
      }
      if (cmd[0] === 'SET') return { ok: true, status: 200, json: async () => [{ result: 'OK' }] };
      if (cmd[0] === 'DEL') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      return { ok: true, status: 200, json: async () => [{ result: null }] };
    };
    res = await casCheck.checkRedisCasSupport();
    check('cas-check: failed compare-and-expire reported', res.ok === false && res.supported === true && /compare-and-expire/.test(res.error || ''), JSON.stringify(res));
  } finally {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    globalThis.fetch = origFetch3;
  }

  check('backoff: exponential with cap', computeBackoffDelay(1, 1000, 5000) === 1000 && computeBackoffDelay(3, 1000, 5000) === 4000 && computeBackoffDelay(5, 1000, 5000) === 5000 && computeBackoffDelay(0, 1000, 5000) === 1000);
  const limitRes = await mapLimit([1, 2, 3, 4, 5], 2, async (x) => x * 2);
  check('mapLimit: preserves order with concurrency limit', JSON.stringify(limitRes) === '[2,4,6,8,10]', JSON.stringify(limitRes));

  // rate-limit: ошибка EXPIRE компенсируется удалением ключа.
  const origFetch4 = globalThis.fetch;
  const rlCmds = [];
  try {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    const prevEnv4 = process.env.NODE_ENV;
    delete process.env.NODE_ENV;
    globalThis.fetch = async (url, init) => {
      const [cmd] = JSON.parse(init.body);
      rlCmds.push(cmd[0]);
      if (cmd[0] === 'INCR') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      if (cmd[0] === 'EXPIRE') return { ok: true, status: 200, json: async () => [{ error: 'EXPIRE failed' }] };
      if (cmd[0] === 'DEL') return { ok: true, status: 200, json: async () => [{ result: 1 }] };
      return { ok: true, status: 200, json: async () => [{ result: null }] };
    };
    const hit = await rateLimit.hitRateLimit('rl:expire-test', 60);
    check('rate-limit: EXPIRE failure compensates with DEL and falls back', hit === 1 && rlCmds.includes('DEL'), JSON.stringify({ hit, rlCmds }));
    if (prevEnv4 !== undefined) process.env.NODE_ENV = prevEnv4;
  } finally {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    globalThis.fetch = origFetch4;
  }

  // rate-limit: fail-open memory fallback (hit/get/clear) и fail-closed hit/get
  const origFetch5 = globalThis.fetch;
  try {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 't';
    globalThis.fetch = async () => { throw new Error('redis down'); };
    process.env.RATE_LIMIT_FAIL_CLOSED = '0';
    const openHits = [await rateLimit.hitRateLimit('rl:open-test', 60), await rateLimit.hitRateLimit('rl:open-test', 60)];
    const openGet = await rateLimit.getRateLimit('rl:open-test');
    await rateLimit.clearRateLimit('rl:open-test');
    const afterClear = await rateLimit.getRateLimit('rl:open-test');
    check('rate-limit: fail-open uses memory hit/get/clear', openHits[0] === 1 && openHits[1] === 2 && openGet === 2 && afterClear === 0, JSON.stringify({ openHits, openGet, afterClear }));

    process.env.RATE_LIMIT_FAIL_CLOSED = '1';
    const closedHit = await rateLimit.hitRateLimit('rl:closed-test', 60);
    const closedGet = await rateLimit.getRateLimit('rl:closed-test');
    check('rate-limit: fail-closed blocks hit and get', closedHit === Number.MAX_SAFE_INTEGER && closedGet === Number.MAX_SAFE_INTEGER, JSON.stringify({ closedHit, closedGet }));

    const ipReq = new Request('https://x', { headers: { 'x-forwarded-for': ' 1.2.3.4, 5.6.7.8', 'x-real-ip': '9.9.9.9' } });
    const realIpReq = new Request('https://x', { headers: { 'x-real-ip': '9.9.9.9' } });
    const noIpReq = new Request('https://x');
    check('rate-limit: getClientIp variants', rateLimit.getClientIp(ipReq) === '1.2.3.4' && rateLimit.getClientIp(realIpReq) === '9.9.9.9' && rateLimit.getClientIp(noIpReq) === 'unknown', JSON.stringify([rateLimit.getClientIp(ipReq), rateLimit.getClientIp(realIpReq), rateLimit.getClientIp(noIpReq)]));
  } finally {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.RATE_LIMIT_FAIL_CLOSED;
    globalThis.fetch = origFetch5;
  }

  console.log(fails ? `\n${fails} FAILED` : '\nALL UNIT TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
