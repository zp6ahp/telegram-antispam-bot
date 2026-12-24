import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { t } from '../lib/i18n/index.js';

const WebhookStatus = (await import('../components/system/WebhookStatus.js')).default;
const WebhookCard = (await import('../components/system/WebhookCard.js')).default;

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const render = (Component, props = {}) => renderToStaticMarkup(React.createElement(Component, props));
const tr = (key, vars) => t('ru', key, vars);

test('WebhookStatus branches: all states SSR', () => {
  let html = render(WebhookStatus, { webhook: null, bot: { botTokenSet: true } });
  check('WebhookStatus: null webhook shows noToken', html.includes('alert-warn') && html.includes(tr('system.webhookStatus.noToken')), html);

  html = render(WebhookStatus, { webhook: { ok: false, reason: 'no_token' }, bot: { botTokenSet: true } });
  check('WebhookStatus: reason no_token shows noToken', html.includes(tr('system.webhookStatus.noToken')), html);

  html = render(WebhookStatus, { webhook: { ok: false }, bot: { botTokenSet: true } });
  check('WebhookStatus: error without message falls back to fetchFailed', html.includes('alert-error') && html.includes(tr('system.webhookStatus.fetchFailed')), html);

  html = render(WebhookStatus, {
    webhook: {
      ok: true, connected: true, hasSecret: true,
      info: { url: 'https://x/api/webhook', pending_update_count: 3, last_error_message: 'last delivery error' },
    },
    bot: { botTokenSet: true },
  });
  check(
    'WebhookStatus: connected with last delivery error and secret set',
    html.includes(tr('system.webhookStatus.connected')) &&
      html.includes(tr('system.webhookStatus.lastDeliveryError', { message: 'last delivery error' })) &&
      !html.includes(tr('system.webhookStatus.noSecretWarning')),
    html
  );

  html = render(WebhookStatus, {
    webhook: { ok: true, connected: true, hasSecret: false, info: { url: 'https://x/api/webhook', pending_update_count: 0 } },
    bot: { botTokenSet: true },
  });
  check(
    'WebhookStatus: connected without secret warning and without errors',
    html.includes(tr('system.webhookStatus.noDeliveryErrors')) && html.includes(tr('system.webhookStatus.noSecretWarning')),
    html
  );

  html = render(WebhookStatus, {
    webhook: {
      ok: true, connected: false, expectedUrl: 'https://new.example/api/webhook',
      info: { url: 'https://old.example/api/webhook', last_error_message: 'old error' },
    },
    bot: { botTokenSet: true },
  });
  check(
    'WebhookStatus: not connected with current URL, expected URL and last error',
    html.includes(tr('system.webhookStatus.notConnected')) &&
      html.includes(tr('system.webhookStatus.currentTelegram')) &&
      html.includes('https://old.example/api/webhook') &&
      html.includes('https://new.example/api/webhook') &&
      html.includes(tr('system.webhookStatus.lastError', { message: 'old error' })),
    html
  );

  html = render(WebhookStatus, {
    webhook: { ok: true, connected: false, info: null },
    bot: { botTokenSet: true },
  });
  check(
    'WebhookStatus: not connected without info/expectedUrl uses defaults',
    html.includes(tr('system.webhookStatus.notConnected')) &&
      html.includes(tr('system.webhookStatus.appUrlMissing')) &&
      !html.includes(tr('system.webhookStatus.currentTelegram')),
    html
  );
});

test('WebhookCard branches: appUrl sources, busy, disabled and placeholders', () => {
  const baseSystem = {
    bot: { botTokenSet: true },
    webhookSecret: { set: true },
    webhook: { ok: true, connected: true, info: { url: 'https://x/api/webhook', pending_update_count: 0 }, hasSecret: true },
    appUrl: 'https://panel.example',
    appUrlSource: 'panel',
    detectedAppUrl: 'https://detected.example',
  };
  const noop = () => {};

  let html = render(WebhookCard, {
    system: baseSystem,
    sysDraft: { appUrl: 'https://panel.example' },
    setSysField: noop, onApplyWebhook: noop, onRefresh: noop, webhookBusy: false,
  });
  check(
    'WebhookCard: panel source and detected appUrl placeholder',
    html.includes(tr('system.webhook.apply')) &&
      html.includes(tr('system.webhook.sourcePanel')) &&
      html.includes('https://detected.example'),
    html
  );

  html = render(WebhookCard, {
    system: {
      bot: { botTokenSet: false },
      webhookSecret: { set: false },
      webhook: { ok: false, reason: 'no_token' },
      appUrl: '',
      appUrlSource: 'none',
      detectedAppUrl: '',
    },
    sysDraft: { appUrl: '' },
    setSysField: noop, onApplyWebhook: noop, onRefresh: noop, webhookBusy: true,
  });
  check(
    'WebhookCard: busy, no token/secret, notSet URL and default placeholder',
    html.includes(tr('system.webhook.applying')) &&
      html.includes(tr('system.webhook.notSet')) &&
      html.includes('https://my-bot.vercel.app') &&
      (html.match(/disabled=""/g) || []).length >= 2,
    html
  );

  html = render(WebhookCard, {
    system: { ...baseSystem, appUrl: 'https://env.example', appUrlSource: 'env', detectedAppUrl: '' },
    sysDraft: { appUrl: 'https://env.example' },
    setSysField: noop, onApplyWebhook: noop, onRefresh: noop, webhookBusy: false,
  });
  check(
    'WebhookCard: env source',
    html.includes(tr('system.webhook.sourceEnv')) && html.includes('https://env.example'),
    html
  );

  html = render(WebhookCard, {
    system: { botTokenSet: true, webhook: null, appUrl: '', appUrlSource: 'none' },
    sysDraft: { appUrl: '' },
    setSysField: noop, onApplyWebhook: noop, onRefresh: noop, webhookBusy: false,
  });
  check(
    'WebhookCard: missing bot/webhookSecret objects fall back safely',
    html.includes(tr('system.webhook.apply')) && html.includes(tr('system.webhook.notSet')),
    html
  );

  html = render(WebhookCard, {
    system: { ...baseSystem, webhookSecret: { set: false } },
    sysDraft: { appUrl: 'https://panel.example' },
    setSysField: noop, onApplyWebhook: noop, onRefresh: noop, webhookBusy: false,
  });
  check(
    'WebhookCard: token set but webhook secret missing disables apply',
    html.includes(tr('system.webhook.apply')) && (html.match(/disabled=""/g) || []).length >= 1,
    html
  );
});

test('WebhookCard coverage: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL UI WEBHOOK COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
