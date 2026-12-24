import test, { afterEach } from 'node:test';
import { React, render, screen, fireEvent, cleanup, createChecker } from './ui-interactive-helpers.mjs';
import WebhookCard from '../components/system/WebhookCard.js';
import { t, DEFAULT_LOCALE } from '../lib/i18n/index.js';

afterEach(() => cleanup());
const { check, assertDone } = createChecker();

test('WebhookCard interactive: appUrl change and apply/refresh callbacks', () => {
  const calls = { fields: [], apply: 0, refresh: 0 };
  const system = {
    bot: { botTokenSet: true },
    webhookSecret: { set: true },
    webhook: { ok: true, connected: true, hasSecret: true, info: { url: 'https://x/api/webhook', pending_update_count: 0 } },
    appUrl: 'https://x',
    appUrlSource: 'panel',
    detectedAppUrl: '',
  };
  render(
    React.createElement(WebhookCard, {
      system,
      sysDraft: { appUrl: 'https://x' },
      setSysField: (key, value) => calls.fields.push([key, value]),
      onApplyWebhook: () => { calls.apply++; },
      onRefresh: () => { calls.refresh++; },
      webhookBusy: false,
    })
  );

  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://new.example' } });
  check(
    'WebhookCard: input change forwards appUrl to setSysField',
    calls.fields.length === 1 && calls.fields[0][0] === 'appUrl' && calls.fields[0][1] === 'https://new.example',
    JSON.stringify(calls.fields)
  );

  fireEvent.click(screen.getByRole('button', { name: t(DEFAULT_LOCALE, 'system.webhook.apply') }));
  fireEvent.click(screen.getByRole('button', { name: t(DEFAULT_LOCALE, 'system.webhook.refreshStatus') }));
  check('WebhookCard: apply and refresh buttons trigger callbacks', calls.apply === 1 && calls.refresh === 1, JSON.stringify(calls));
  assertDone();
});
