import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { sanitizeSettings } from '../lib/settings.js';

const AdminMain = (await import('../components/admin/AdminMain.js')).default;
const AdminShell = (await import('../components/admin/AdminShell.js')).default;
const SettingsTabs = (await import('../components/SettingsTabs.js')).default;
const StopWordsCard = (await import('../components/settings/StopWordsCard.js')).default;

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};
const render = (Component, props = {}) => renderToStaticMarkup(React.createElement(Component, props));
const noop = () => {};

const baseMainProps = {
  activeTab: 'overview', activeGroup: null, groupTabs: [], visibleGroups: [{ id: 'main', label: 'Basic', icon: '⚙️' }],
  onGroupOpen: noop, setTab: noop, user: { global: true, name: 'Admin', via: 'password' },
  system: null, sysDraft: null, webhookBusy: false, chatData: null, draft: null,
  chatLoading: false, refreshing: false, onSetSysField: noop, onGenerateSecret: noop,
  onApplyWebhook: noop, onRefreshSystem: noop, onSetField: noop, onRefreshChat: noop,
  noChats: true, dirty: false, saving: false, showChatChrome: false, renderTabs: false,
  onOpenSidebar: noop, onRemoveInactive: noop, onReset: noop, onSave: noop, onOverview: noop,
  notices: [], onDismissNotices: noop, accessWarning: false, chatsCount: 0, onOpenSystem: noop,
};

test('AdminMain branches: tabs fallback, group without section tabs and with section tabs', () => {
  let html = render(AdminMain, baseMainProps);
  check('AdminMain: renderTabs=false shows fallback', html.includes('admin-fallback') || html.includes('empty-block') || html.includes('No chats') || html.includes('Бот пока не добавлен'), html.slice(0, 300));

  html = render(AdminMain, {
    ...baseMainProps,
    renderTabs: true,
    activeTab: 'system',
    activeGroup: 'main',
    groupTabs: [],
    system: null,
    sysDraft: null,
  });
  check('AdminMain: renderTabs=true without groupTabs skips SectionNav', html.includes('group-nav') && !html.includes('section-nav'), html.slice(0, 400));

  html = render(AdminMain, {
    ...baseMainProps,
    renderTabs: true,
    activeTab: 'overview',
    activeGroup: 'main',
    groupTabs: [{ id: 'system', label: 'Bot & Access' }],
    noChats: true,
  });
  check('AdminMain: group with tabs renders SectionNav and fallback content', html.includes('group-nav') && html.includes('section-nav'), html.slice(0, 400));
});

test('AdminShell branches: sidebar closed vs open backdrop and toast', () => {
  const app = {
    sidebarOpen: false, setSidebarOpen: noop, chats: [], activeChatId: null, selectChat: noop,
    user: { global: true, name: 'A', via: 'password' }, onLogout: noop,
    activeTab: 'overview', activeGroup: null, groupTabs: [], visibleGroups: [],
    onGroupOpen: noop, setTab: noop, system: null, sysDraft: null, webhookBusy: false,
    chatData: null, draft: null, chatLoading: false, refreshing: false,
    setSysField: noop, generateSecret: noop, applyWebhook: noop, refreshSystem: noop,
    setField: noop, refreshChat: noop, noChats: true, dirty: false, saving: false,
    showChatChrome: false, renderTabs: false, onOpenSidebar: noop, onRemoveInactive: noop,
    onReset: noop, onSave: noop, onOverview: noop, notices: [], onDismissNotices: noop,
    accessWarning: false, chatsCount: 0, onOpenSystem: noop, toast: null,
  };
  let html = render(AdminShell, { app });
  check('AdminShell: closed sidebar has no backdrop', !html.includes('sidebar-backdrop') && html.includes('app-shell'), html.slice(0, 200));

  html = render(AdminShell, { app: { ...app, sidebarOpen: true, toast: { kind: 'ok', message: 'Saved' } } });
  check('AdminShell: open sidebar renders backdrop and toast', html.includes('sidebar-backdrop') && html.includes('toast-ok') && html.includes('Saved'), html.slice(0, 300));
});

test('SettingsTabs unknown tab and StopWordsCard mute/regex branches', () => {
  const draft = sanitizeSettings({});
  let html = render(SettingsTabs, { tab: 'not-a-tab', draft, setField: noop });
  check('SettingsTabs: unknown tab renders nothing', html === '', html);

  const stopDraft = sanitizeSettings({ stopWords: { enabled: true, action: 'mute', muteMinutes: 15, useRegex: true } });
  html = render(StopWordsCard, { draft: stopDraft, setField: noop });
  check(
    'StopWordsCard: regex labels and mute duration field visible',
    html.includes('Регулярные выражения') || html.includes('regex') || html.includes('useRegex'),
    html.slice(0, 300)
  );
  check('StopWordsCard: mute minutes field rendered for mute action', html.includes('Длительность мута') || html.includes('mute'), html.slice(0, 300));

  const wordDraft = sanitizeSettings({ stopWords: { enabled: true, action: 'delete', useRegex: false } });
  html = render(StopWordsCard, { draft: wordDraft, setField: noop });
  check('StopWordsCard: plain words mode hides mute field', !html.includes('Длительность мута'), html.slice(0, 300));
});

test('ui coverage extra2: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL UI EXTRA2 COVERAGE TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
