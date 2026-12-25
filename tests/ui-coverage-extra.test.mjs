import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { t } from '../lib/i18n/index.js';

const AccessCard = (await import('../components/system/AccessCard.js')).default;
const SecretsCard = (await import('../components/system/SecretsCard.js')).default;
const LogsTab = (await import('../components/LogsTab.js')).default;
const StatsGrid = (await import('../components/overview/StatsGrid.js')).default;

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const render = (Component, props = {}) => renderToStaticMarkup(React.createElement(Component, props));
const tr = (key, vars) => t('ru', key, vars);
const noop = () => {};

test('AccessCard branches: admin counts/sources and password states', () => {
  let html = render(AccessCard, {
    system: {
      adminIds: [1, 2], adminIdsSource: 'panel',
      password: { panelSet: true, envSet: false },
    },
    sysDraft: { adminIds: '1\n2', newPassword: '', newPasswordConfirm: '' },
    setSysField: noop,
  });
  check(
    'AccessCard: panel source, admin count and panel password',
    html.includes(tr('system.access.adminsCount', { n: 2 })) &&
      html.includes(tr('system.access.sourcePanel')) &&
      html.includes(tr('system.access.password.panelSet')),
    html
  );

  html = render(AccessCard, {
    system: {
      adminIds: [], adminIdsSource: 'env',
      password: { panelSet: false, envSet: true },
    },
    sysDraft: { adminIds: '', newPassword: '', newPasswordConfirm: '' },
    setSysField: noop,
  });
  check(
    'AccessCard: env source, empty admins and env password',
    html.includes(tr('system.access.adminsEmpty')) &&
      html.includes(tr('system.access.sourceEnv')) &&
      html.includes(tr('system.access.password.envSet')),
    html
  );

  html = render(AccessCard, {
    system: { adminIdsSource: 'none' },
    sysDraft: { adminIds: '', newPassword: '', newPasswordConfirm: '' },
    setSysField: noop,
  });
  check(
    'AccessCard: missing arrays and password default to empty/none',
    html.includes(tr('system.access.adminsEmpty')) &&
      html.includes(tr('system.access.sourceNone')) &&
      html.includes(tr('system.access.password.notSet')),
    html
  );
});

test('SecretsCard branches: set/unset/source variants and missing sections', () => {
  const fullDraft = { webhookSecret: 'w', setupSecret: 's', casApiKey: 'c' };
  let html = render(SecretsCard, {
    system: {
      webhookSecret: { set: true, source: 'panel' },
      setupSecret: { set: true, source: 'panel' },
      cas: { keySet: true, source: 'panel' },
    },
    sysDraft: fullDraft,
    setSysField: noop,
    onGenerateSecret: noop,
  });
  check(
    'SecretsCard: all secrets set from panel use hidden placeholders',
    (html.match(new RegExp(tr('system.secrets.placeholderHidden'), 'g')) || []).length >= 2 &&
      html.includes(tr('system.secrets.cas.set')),
    html
  );

  html = render(SecretsCard, {
    system: {
      webhookSecret: { set: false, source: 'none' },
      setupSecret: { set: false, source: 'env' },
      cas: { keySet: false, source: 'none' },
    },
    sysDraft: { webhookSecret: '', setupSecret: '', casApiKey: '' },
    setSysField: noop,
    onGenerateSecret: noop,
  });
  check(
    'SecretsCard: unset secrets and env source',
    html.includes(tr('system.secrets.notSet')) &&
      html.includes(tr('system.secrets.cas.notSet')) &&
      html.includes(tr('system.secrets.placeholderGenerate')) &&
      html.includes(tr('system.secrets.cas.placeholder')),
    html
  );

  html = render(SecretsCard, {
    system: {},
    sysDraft: { webhookSecret: '', setupSecret: '', casApiKey: '' },
    setSysField: noop,
    onGenerateSecret: noop,
  });
  check(
    'SecretsCard: missing secret sections fall back to empty objects',
    html.includes(tr('system.secrets.notSet')) && html.includes(tr('system.secrets.cas.notSet')),
    html
  );
});

test('LogsTab branches: empty/non-array logs, loading and full row metadata', () => {
  let html = render(LogsTab, { logs: null, onRefresh: noop, loading: true });
  check(
    'LogsTab: null logs -> empty state and refreshing button',
    html.includes(tr('logs.empty')) && html.includes(tr('common.refreshing')) && html.includes('disabled=""'),
    html
  );

  html = render(LogsTab, { logs: [], onRefresh: noop, loading: false });
  check(
    'LogsTab: empty list -> refresh button enabled',
    html.includes(tr('logs.empty')) && html.includes(tr('common.refresh')) && !html.includes('disabled=""'),
    html
  );

  const now = Date.now();
  html = render(LogsTab, {
    logs: [
      {
        t: now, type: 'unknown_type', userName: '', userId: 0,
        reason: 'Reason text', snippet: 'Snippet text', filter: 'links',
        minutes: 15, count: 2, max: 3, by: 'Mod', error: 'fail',
      },
      { t: now, type: '' },
    ],
    onRefresh: noop,
    loading: false,
  });
  check(
    'LogsTab: full row meta (reason, snippet, filter, minutes, warnings, by, error) and fallback type',
    html.includes(tr('logs.system')) &&
      html.includes('Snippet text') && html.includes(tr('logs.filter', { name: 'Ссылки' })) &&
      html.includes(tr('logs.mute', { minutes: 15 })) &&
      html.includes(tr('logs.warnings', { count: 2, max: 3 })) &&
      html.includes(tr('logs.moderator', { name: 'Mod' })) &&
      html.includes(tr('logs.error', { error: 'fail' })) &&
      html.includes(tr('logs.event')),
    html.slice(0, 500)
  );
});

test('StatsGrid branches: stats/daily data and empty stats fallback', () => {
  const today = new Date().toISOString().slice(0, 10);
  let html = render(StatsGrid, {
    chatData: {
      stats: {
        messages: 10, spam: 2, warns: 1, punishments: 1, captchaPass: 3, captchaFail: 0,
        daily: { [today]: { messages: 5, spam: 1 } },
      },
    },
    onTab: noop,
  });
  check(
    'StatsGrid: renders cards and non-empty chart bars',
    html.includes(tr('stats.messages')) && html.includes('stats-grid') && html.includes('chart-bar bar-msg') && html.includes('chart-bar bar-spam'),
    html.slice(0, 300)
  );

  html = render(StatsGrid, { chatData: {}, onTab: noop });
  check(
    'StatsGrid: missing stats/daily falls back to zeros',
    html.includes(tr('stats.messages')) && !html.includes('height:6%') && html.includes('height:2%'),
    html.slice(0, 300)
  );
});

test('ui coverage extra: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL UI EXTRA COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
