import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sanitizeSettings } from '../lib/settings.js';

const SettingsTabs = (await import('../components/SettingsTabs.js')).default;
const SystemTab = (await import('../components/SystemTab.js')).default;
const OverviewTab = (await import('../components/OverviewTab.js')).default;
const LogsTab = (await import('../components/LogsTab.js')).default;
const AdsTab = (await import('../components/AdsTab.js')).default;
const Sidebar = (await import('../components/admin/Sidebar.js')).default;
const Topbar = (await import('../components/admin/Topbar.js')).default;
const { GroupNav, SectionNav } = await import('../components/admin/Navigation.js');
const AdminContent = (await import('../components/admin/AdminContent.js')).default;
const ScheduleFields = (await import('../components/ads/ScheduleFields.js')).default;
const { ScheduleDaysField } = await import('../components/ads/ScheduleFields.js');
const { makeDraft } = await import('../components/ads/adsSerialize.js');

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const render = (Component, props = {}) => renderToStaticMarkup(React.createElement(Component, props));
const noop = () => {};

test('all main UI components SSR', async () => {
  const draft = sanitizeSettings({});

  for (const tab of ['text', 'newbies', 'rules', 'warnings']) {
    const html = render(SettingsTabs, { tab, draft, setField: noop });
    check(`SettingsTabs ${tab} renders`, html.includes('card') && html.length > 500);
  }

  const sysDraft = {
    botToken: '', webhookSecret: '', setupSecret: '', casApiKey: '',
    newPassword: '', newPasswordConfirm: '', adminIds: '123', appUrl: '',
  };
  const system = {
    bot: { botTokenSet: true, source: 'panel', botUsername: 'bot', botId: 1 },
    webhookSecret: { set: true, source: 'panel' },
    setupSecret: { set: true, source: 'panel' },
    cas: { keySet: true, source: 'panel' },
    password: { panelSet: true, envSet: false },
    adminIds: [123], adminIdsSource: 'panel',
    appUrl: 'https://x', appUrlSource: 'panel', detectedAppUrl: 'https://x',
    storage: { configured: true }, secretsUnreadable: false,
    updatedAt: Date.now(), updatedBy: 'Admin', cron: null, serverNow: Date.now(),
    webhook: { ok: true, connected: true, info: { url: 'https://x/api/webhook', pending_update_count: 0 }, hasSecret: true },
  };
  let html = render(SystemTab, {
    system, sysDraft, setSysField: noop, onGenerateSecret: noop,
    onApplyWebhook: noop, onRefresh: noop, webhookBusy: false,
  });
  check('SystemTab renders all cards', html.includes('Telegram-бот') && html.includes('Секреты') && html.includes('Доступ к панели') && html.includes('Cron'));
  html = render(SystemTab, {
    system: {
      ...system,
      storage: { configured: false },
      secretsUnreadable: true,
      bot: { botTokenSet: false, source: 'none' },
      webhookSecret: { set: false, source: 'none' },
      webhook: { ok: false, reason: 'no_token' },
    },
    sysDraft,
    setSysField: noop,
    onGenerateSecret: noop,
    onApplyWebhook: noop,
    onRefresh: noop,
    webhookBusy: false,
  });
  check('SystemTab renders warnings and empty states', html.includes('Redis не настроен') && html.includes('Не удалось расшифровать') && html.includes('Токен бота не задан'));

  const chatData = {
    info: { id: -1, title: 'Chat', username: '', active: true },
    stats: { messages: 10, spam: 2, warns: 1, punishments: 1, captchaPass: 3, captchaFail: 0, daily: {} },
    logs: [],
    settings: draft,
  };
  html = render(OverviewTab, { chatData, draft, setField: noop, onTab: noop });
  check('OverviewTab renders stats/chart', html.includes('Активность за 7 дней') && html.includes('Модерация включена'));

  html = render(LogsTab, {
    logs: [{ t: Date.now(), type: 'delete', userName: 'User', userId: 1, reason: 'spam', filter: 'links', by: 'Bot' }],
    onRefresh: noop,
    loading: false,
  });
  check('LogsTab renders log row', html.includes('Удалено сообщение') && html.includes('spam'));

  html = render(AdsTab, { chatId: -1, chatTitle: 'Chat' });
  check('AdsTab renders empty state', html.includes('Рекламных постов пока нет'));

  html = render(Sidebar, {
    chats: [{ id: -1, title: 'Chat', active: true, type: 'supergroup' }],
    activeChatId: -1, onSelectChat: noop, user: { name: 'Admin', via: 'password', global: true }, onLogout: noop, open: false,
  });
  check('Sidebar renders chat/user', html.includes('AntiSpam Bot') && html.includes('Chat'));
  html = render(Sidebar, {
    chats: [
      { id: -1, title: 'Active chat', username: 'active_chat', active: true, type: 'supergroup' },
      { id: -2, title: 'Inactive chat', username: 'inactive_chat', active: false, type: 'supergroup' },
    ],
    activeChatId: -1, onSelectChat: noop, user: { name: 'Admin', via: 'password', global: true }, onLogout: noop, open: false,
  });
  check(
    'Sidebar chat description: colored ID badge, username, no extra off badge',
    html.includes('chat-id-badge chat-id-badge-sm is-in') &&
      html.includes('chat-id-badge chat-id-badge-sm is-out') &&
      html.includes('@active_chat') &&
      html.includes('@inactive_chat') &&
      !html.includes('badge-off') &&
      html.includes('ID -1') &&
      html.includes('ID -2')
  );

  const topbarProps = {
    activeTab: 'overview', onSystemTab: false, chatData, noChats: false, user: { global: true },
    dirty: false, saving: false, showChatChrome: true, renderTabs: true,
    onOpenSidebar: noop, onRemoveInactive: noop, onReset: noop, onSave: noop, onOverview: noop,
  };
  html = render(Topbar, topbarProps);
  check(
    'Topbar saved state: green Saved button, no extra unsaved label',
    html.includes('Chat') &&
      html.includes('Сохранено ✓') &&
      html.includes('topbar-save-btn is-saved') &&
      html.includes('disabled=""') &&
      !html.includes('не сохранено') &&
      !html.includes('class="unsaved"')
  );
  html = render(Topbar, { ...topbarProps, onSystemTab: true, chatData: { ...chatData, info: { ...chatData.info, username: 'chat_user', active: true } } });
  check(
    'Topbar always shows chat name and only colored ID badge in subtitle',
    html.includes('Chat') &&
      !html.includes('Настройки бота') &&
      html.includes('chat-id-badge is-in') &&
      html.includes('<code>-1</code>') &&
      !html.includes('@chat_user') &&
      !html.includes('page-sub">ID: <code>-1</code> ·')
  );
  html = render(Topbar, { ...topbarProps, chatData: { ...chatData, info: { ...chatData.info, active: false } } });
  check('Topbar inactive chat uses red ID badge', html.includes('chat-id-badge is-out') && html.includes('<code>-1</code>'));
  html = render(Topbar, { ...topbarProps, dirty: true });
  check(
    'Topbar dirty state: active Save button with dirty class',
    html.includes('Сохранить') &&
      html.includes('topbar-save-btn is-dirty') &&
      !html.includes('Сохранено ✓') &&
      !html.includes('не сохранено') &&
      !/topbar-save-btn[^>]*disabled/.test(html)
  );
  html = render(Topbar, { ...topbarProps, dirty: true, saving: true });
  check('Topbar saving state: Saving… disabled', html.includes('Сохранение…') && /topbar-save-btn[^>]*disabled/.test(html));

  html = render(GroupNav, { groups: [{ id: 'main', icon: '⚙️', label: 'Основные' }], activeGroup: 'main', onOpen: noop });
  check('GroupNav renders', html.includes('Основные') && html.includes('class="group-nav"') && html.includes('group-btn active'));
  html = render(SectionNav, { tabs: [{ id: 'overview', label: 'Обзор' }], activeTab: 'overview', onSelect: noop });
  check('SectionNav renders', html.includes('Обзор') && html.includes('class="section-nav"') && html.includes('section-btn active'));

  // Единая геометрия основного и дополнительного меню (десктоп + мобильный).
  const navCss = readFileSync(new URL('../app/styles/navigation.css', import.meta.url), 'utf8');
  const respCss = readFileSync(new URL('../app/styles/responsive.css', import.meta.url), 'utf8');
  check(
    'menus share grid and width',
    /\.group-nav,\s*\.section-nav\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)[^}]*max-width:\s*680px/s.test(navCss) &&
      !/auto-fill/.test(navCss)
  );
  check(
    'menu buttons share size/typography',
    /\.group-btn,\s*\.section-btn\s*\{[^}]*min-height:\s*48px[^}]*font-size:\s*13\.5px/s.test(navCss)
  );
  const layoutSrc = readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8');
  const styleFiles = readdirSync(new URL('../app/styles/', import.meta.url)).filter((f) => f.endsWith('.css'));
  const missingImports = styleFiles.filter((f) => !layoutSrc.includes(`./styles/${f}`));
  check('all CSS modules are imported by layout', missingImports.length === 0 && styleFiles.length >= 17, JSON.stringify(missingImports));
  check(
    'mobile menus share grid/button rules',
    /\.group-nav,\s*\.section-nav\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)[^}]*max-width:\s*none/s.test(respCss) &&
      /\.group-btn,\s*\.section-btn\s*\{[^}]*min-height:\s*46px[^}]*font-size:\s*12px/s.test(respCss)
  );

  const topbarCss = readFileSync(new URL('../app/styles/topbar.css', import.meta.url), 'utf8');
  check(
    'sticky header and mobile input zoom safeguards',
    /position:\s*sticky/.test(topbarCss) &&
      /scroll-padding-top/.test(topbarCss) &&
      /scroll-margin-top/.test(topbarCss) &&
      /\.head-wrap\s*\{[^}]*z-index:\s*30/s.test(topbarCss) &&
      /font-size:\s*16px/.test(respCss) &&
      /interactiveWidget:\s*'resizes-content'/.test(layoutSrc)
  );

  const schedBase = makeDraft(null);
  html = render(ScheduleFields, { draft: { ...schedBase, schedType: 'once' }, setDraftField: noop });
  check('ScheduleFields: once renders date field', html.includes('Дата и время отправки') && html.includes('datetime-local'));
  html = render(ScheduleFields, { draft: { ...schedBase, schedType: 'weekly' }, setDraftField: noop });
  check('ScheduleFields: weekly renders time field', html.includes('Время отправки') && html.includes('type="time"'));
  html = render(ScheduleFields, { draft: { ...schedBase, schedType: 'daily' }, setDraftField: noop });
  check('ScheduleFields: daily renders time field', html.includes('Время отправки'));
  html = render(ScheduleFields, { draft: { ...schedBase, schedType: 'interval' }, setDraftField: noop });
  check('ScheduleFields: interval renders interval field', html.includes('Интервал между отправками'));
  html = render(ScheduleDaysField, { draft: { ...schedBase, schedType: 'weekly' }, setDraftField: noop });
  check('ScheduleDaysField: weekly renders day buttons', html.includes('Дни недели') && html.includes('Пн') && html.includes('Вс'));
  html = render(ScheduleDaysField, { draft: { ...schedBase, schedType: 'daily' }, setDraftField: noop });
  check('ScheduleDaysField: non-weekly renders nothing', html === '');

  html = render(AdminContent, {
    activeTab: 'overview', user: { global: true }, system, sysDraft, webhookBusy: false,
    chatData, draft, chatLoading: false, refreshing: false,
    onSetSysField: noop, onGenerateSecret: noop, onApplyWebhook: noop, onRefreshSystem: noop,
    onSetField: noop, onTab: noop, onRefreshChat: noop,
  });
  check('AdminContent overview renders', html.includes('Активность за 7 дней'));

  html = render(AdminContent, {
    activeTab: 'logs', user: { global: true }, system, sysDraft, webhookBusy: false,
    chatData: { ...chatData, logs: [{ t: Date.now(), type: 'warn', userName: 'U', userId: 1 }] },
    draft, chatLoading: false, refreshing: false,
    onSetSysField: noop, onGenerateSecret: noop, onApplyWebhook: noop, onRefreshSystem: noop,
    onSetField: noop, onTab: noop, onRefreshChat: noop,
  });
  check('AdminContent logs renders', html.includes('Журнал действий'));

  const baseContentProps = {
    user: { global: true }, system, sysDraft, webhookBusy: false, chatData, draft,
    chatLoading: false, refreshing: false,
    onSetSysField: noop, onGenerateSecret: noop, onApplyWebhook: noop, onRefreshSystem: noop,
    onSetField: noop, onTab: noop, onRefreshChat: noop,
  };
  html = render(AdminContent, { ...baseContentProps, activeTab: 'system' });
  check('AdminContent system renders cards', html.includes('Telegram-бот') && html.includes('Cron'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'system', system: null, sysDraft: null });
  check('AdminContent system missing renders retry', html.includes('Не удалось загрузить настройки бота'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'overview', chatData: null, draft: null });
  check('AdminContent no chats renders fallback', html.includes('Бот пока не добавлен в чаты'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'ads' });
  check('AdminContent ads renders AdsTab', html.includes('Рекламные посты'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'ads', chatData: null, draft: null, chatLoading: true });
  check('AdminContent ads loading renders spinner', html.includes('Загрузка чата'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'ads', user: { global: false } });
  check('AdminContent ads hidden for non-global', !html.includes('Рекламные посты'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'text' });
  check('AdminContent settings tab renders', html.includes('СТОП') && html.includes('Фильтр ссылок включён'));
  html = render(AdminContent, { ...baseContentProps, activeTab: 'text', draft: null });
  check('AdminContent settings without draft renders fallback', html.includes('Бот пока не добавлен в чаты'));

  console.log(fails ? `\n${fails} FAILED` : '\nALL MAIN UI COMPONENT TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
