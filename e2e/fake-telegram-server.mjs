#!/usr/bin/env node
/**
 * Минимальный фейковый Telegram Bot API для E2E smoke-тестов админки.
 * Слушает только 127.0.0.1; состояние доступно через GET /state,
 * сброс — POST /reset, управление ошибками — POST /control.
 */
import http from 'node:http';

const PORT = Number(process.env.E2E_TG_PORT || 3999);

const emptyState = () => ({
  webhookUrl: '',
  secretToken: '',
  dropPendingUpdates: false,
  setWebhookCalls: 0,
  failedSetWebhookCalls: 0,
  deleteWebhookCalls: 0,
  getWebhookInfoCalls: 0,
  getMeCalls: 0,
  commands: [],
  failSetWebhook: false,
  failDescription: 'Bad Request: E2E_WEBHOOK_FAILED',
});
let state = emptyState();

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
  });

const sendJson = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === 'GET' && url.pathname === '/state') {
    return sendJson(res, 200, state);
  }
  if (req.method === 'POST' && url.pathname === '/reset') {
    state = emptyState();
    return sendJson(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url.pathname === '/control') {
    const body = await readBody(req);
    if (typeof body.failSetWebhook === 'boolean') state.failSetWebhook = body.failSetWebhook;
    if (typeof body.failDescription === 'string' && body.failDescription.trim()) {
      state.failDescription = body.failDescription.trim();
    }
    return sendJson(res, 200, state);
  }

  const match = url.pathname.match(/^\/bot[^/]+\/([A-Za-z][A-Za-z0-9_]*)$/);
  if (!match) return sendJson(res, 404, { ok: false, description: 'Not Found' });
  const method = match[1];

  if (method === 'getMe') {
    state.getMeCalls++;
    return sendJson(res, 200, {
      ok: true,
      result: { id: 123456, is_bot: true, first_name: 'E2E Bot', username: 'e2e_bot' },
    });
  }

  const body = req.method === 'POST' ? await readBody(req) : {};

  if (method === 'setWebhook') {
    state.setWebhookCalls++;
    if (state.failSetWebhook) {
      state.failedSetWebhookCalls++;
      return sendJson(res, 400, {
        ok: false,
        error_code: 400,
        description: state.failDescription,
      });
    }
    state.webhookUrl = String(body.url || '');
    state.secretToken = String(body.secret_token || '');
    state.dropPendingUpdates = Boolean(body.drop_pending_updates);
    return sendJson(res, 200, { ok: true, result: true });
  }
  if (method === 'deleteWebhook') {
    state.deleteWebhookCalls++;
    state.webhookUrl = '';
    return sendJson(res, 200, { ok: true, result: true });
  }
  if (method === 'setMyCommands') {
    state.commands.push({
      count: Array.isArray(body.commands) ? body.commands.length : 0,
      language_code: String(body.language_code || ''),
    });
    return sendJson(res, 200, { ok: true, result: true });
  }
  if (method === 'getWebhookInfo') {
    state.getWebhookInfoCalls++;
    return sendJson(res, 200, {
      ok: true,
      result: {
        url: state.webhookUrl,
        pending_update_count: 0,
        last_error_date: null,
        last_error_message: null,
        allowed_updates: ['message', 'edited_message', 'callback_query', 'chat_member'],
      },
    });
  }

  return sendJson(res, 404, { ok: false, description: `Unsupported method: ${method}` });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[e2e] fake Telegram API on http://127.0.0.1:${PORT}`);
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
