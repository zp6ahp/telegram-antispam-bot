#!/usr/bin/env node
/**
 * Нагрузочная проверка вебхука и профилирование Redis-раундтрипов.
 *
 * Режимы:
 *   node scripts/bench-webhook.mjs                 — локальный HTTP load-test POST /api/webhook (память, без сети)
 *   node scripts/bench-webhook.mjs --redis         — профиль реального Redis (PING / pipeline / getJSONMany / bumpStats)
 *   node scripts/bench-webhook.mjs --requests 300 --concurrency 20
 */
import http from 'node:http';
import { loadLocalEnv } from './load-env.mjs';

const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function summarize(latencies) {
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const round = (n) => Math.round(n * 100) / 100;
  return {
    count: sorted.length,
    meanMs: round(sum / (sorted.length || 1)),
    minMs: round(sorted[0] || 0),
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    p99Ms: round(percentile(sorted, 99)),
    maxMs: round(sorted[sorted.length - 1] || 0),
  };
}

async function runRedisProfile() {
  loadLocalEnv();
  const { getStorageConfig } = await import('../lib/config/env.ts');
  const cfg = getStorageConfig();
  if (!cfg.configured) {
    console.error('❌ Redis не настроен (UPSTASH_REDIS_REST_URL/TOKEN или KV_REST_API_*).');
    process.exitCode = 1;
    return;
  }
  const { redisCommand, redisPipeline } = await import('../lib/store/redis.ts');
  const { getJSONMany, getJSON, setJSON, kvDel } = await import('../lib/store.ts');
  const { bumpStats } = await import('../lib/chatdata/stats.ts');
  const keyA = `bench:${process.pid}:a`;
  const keyB = `bench:${process.pid}:b`;
  const statsChat = -900000000 - (process.pid % 100000);
  const rounds = Number(argValue('--rounds', '40'));

  try {
    await setJSON(keyA, { value: 1 });
    await setJSON(keyB, { value: 2 });
    for (let i = 0; i < 3; i++) {
      await redisCommand(['PING']);
      await redisPipeline([['GET', keyA], ['GET', keyB]]);
    }

    const ping = [];
    for (let i = 0; i < rounds; i++) {
      const t = performance.now();
      await redisCommand(['PING']);
      ping.push(performance.now() - t);
    }

    const pipeline = [];
    for (let i = 0; i < rounds; i++) {
      const t = performance.now();
      await redisPipeline([['GET', keyA], ['GET', keyB]]);
      pipeline.push(performance.now() - t);
    }

    const sequential = [];
    const batch = [];
    for (let i = 0; i < rounds; i++) {
      let t = performance.now();
      await Promise.all([getJSON(keyA, null), getJSON(keyB, null)]);
      sequential.push(performance.now() - t);
      t = performance.now();
      await getJSONMany([keyA, keyB]);
      batch.push(performance.now() - t);
    }

    const bumps = [];
    await kvDel(`chat:stats:${statsChat}`);
    for (let i = 0; i < rounds; i++) {
      const t = performance.now();
      await bumpStats(statsChat, { messages: 1, captchaPass: 1 });
      bumps.push(performance.now() - t);
    }
    const stats = await redisCommand(['GET', `chat:stats:${statsChat}`]);

    console.log('Redis roundtrip profile (one warmed Upstash REST endpoint):');
    console.log('  PING         :', JSON.stringify(summarize(ping)));
    console.log('  pipeline GET2:', JSON.stringify(summarize(pipeline)));
    console.log('  2 × getJSON  :', JSON.stringify(summarize(sequential)));
    console.log('  getJSONMany  :', JSON.stringify(summarize(batch)));
    console.log('  bumpStats    :', JSON.stringify(summarize(bumps)));
    console.log('  bumpStats stored bytes:', String(stats || '').length);
  } finally {
    await kvDel(keyA, keyB, `chat:stats:${statsChat}`).catch(() => {});
  }
}

async function runWebhookLoad() {
  const total = Math.max(1, Number(argValue('--requests', '200')));
  const concurrency = Math.max(1, Number(argValue('--concurrency', '10')));
  const secret = 'bench_secret_12345678';
  const botToken = '123456:BENCHMARK_TOKEN_abcdefghijklmnopqrstuvwxyz';

  // Изолируем бенч от реального Redis и реального Telegram.
  for (const k of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[k];
  process.env.BOT_TOKEN = botToken;
  process.env.TELEGRAM_BOT_TOKEN = '';
  process.env.TELEGRAM_WEBHOOK_SECRET = secret;
  process.env.ASB_CONFIG_CACHE_MS = '3000';
  process.env.ASB_SETTINGS_CACHE_MS = '3000';
  process.env.LOG_LEVEL = 'error';

  const { saveChatInfo } = await import('../lib/chatdata/info.ts');
  const { saveSettings } = await import('../lib/settings-store.ts');
  const { sanitizeSettings } = await import('../lib/settings.ts');
  const { handleMessage } = await import('../lib/bot/messages.ts');
  const { metricsSnapshot, resetMetrics } = await import('../lib/metrics.ts');
  const webhookRoute = await import('../app/api/webhook/route.ts');

  const chatId = -900000100;
  await saveChatInfo({ id: chatId, title: 'Bench Chat', type: 'supergroup' }, { active: true });
  await saveSettings(chatId, sanitizeSettings({
    exemptAdmins: false,
    welcome: { enabled: false },
    spamDb: { enabled: false },
  }));

  const noop = async () => ({ ok: true });
  const mockApi = {
    sendMessage: async () => ({ message_id: 1 }),
    sendPhoto: async () => ({ message_id: 1 }),
    deleteMessage: async () => true,
    restrictChatMember: async () => true,
    banChatMember: async () => true,
    unbanChatMember: async () => true,
    banChatSenderChat: async () => true,
    pinChatMessage: async () => true,
    unpinChatMessage: async () => true,
    getChat: async () => ({ id: chatId, type: 'supergroup', permissions: {} }),
    getChatMember: async () => ({ status: 'member', custom_title: '' }),
    setWebhook: noop,
    deleteWebhook: noop,
    getWebhookInfo: async () => ({ url: '' }),
    setMyCommands: noop,
    getMe: async () => ({ id: 1, username: 'bench_bot' }),
  };

  const g = globalThis;
  g.__asbBotToken = botToken;
  g.__asbBot = {};
  g.__asbBotInit = Promise.resolve({
    handleUpdate: async (update) => {
      const msg = update?.message;
      if (!msg) return;
      await handleMessage({
        api: mockApi,
        chat: msg.chat,
        from: msg.from,
        msg,
        reply: noop,
        answerCallbackQuery: noop,
      });
    },
  });

  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true,"service":"bench"}');
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(`http://127.0.0.1${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: Buffer.concat(chunks),
    });
    const response = await webhookRoute.POST(request);
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    res.end(await response.text());
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/api/webhook`;

  const send = async (i) => {
    const update = {
      update_id: 100000 + i,
      message: {
        message_id: 500000 + i,
        date: Math.floor(Date.now() / 1000),
        chat: { id: chatId, type: 'supergroup', title: 'Bench Chat' },
        from: { id: 5000000 + (i % 40000), is_bot: false, first_name: 'Bench' },
        text: 'hello benchmark message',
      },
    };
    const startedAt = performance.now();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-telegram-bot-api-secret-token': secret,
      },
      body: JSON.stringify(update),
    });
    await res.text();
    return { status: res.status, ms: performance.now() - startedAt };
  };

  resetMetrics();
  for (let i = 0; i < Math.min(5, total); i++) await send(i);

  const latencies = new Array(total);
  const statuses = {};
  let next = 0;
  const startedAt = performance.now();
  const workers = Array.from({ length: concurrency }, async () => {
    for (;;) {
      const i = next++;
      if (i >= total) break;
      const { status, ms } = await send(i + 10);
      statuses[status] = (statuses[status] || 0) + 1;
      latencies[i] = ms;
    }
  });
  await Promise.all(workers);
  const elapsed = (performance.now() - startedAt) / 1000;
  await new Promise((resolve) => server.close(resolve));

  console.log(`Webhook load test (in-process HTTP server + memory store): requests=${total}, concurrency=${concurrency}`);
  console.log('  statuses:', JSON.stringify(statuses));
  console.log('  latency :', JSON.stringify(summarize(latencies)));
  console.log(`  throughput: ${Math.round(total / elapsed)} req/s (${Math.round(elapsed * 1000)} ms)`);
  console.log('  metrics :', JSON.stringify(metricsSnapshot()));
}

if (hasFlag('--redis')) {
  await runRedisProfile();
} else {
  await runWebhookLoad();
}
