'use client';

import { useEffect, useRef, useState } from 'react';
import LoginScreen from './LoginScreen';
import SetupScreen from './SetupScreen';
import OverviewTab from './OverviewTab';
import SettingsTabs from './SettingsTabs';
import LogsTab from './LogsTab';
import SystemTab from './SystemTab';
import AdsTab from './AdsTab';

const GROUPS = [
  { id: 'main', icon: '⚙️', label: 'Основные' },
  { id: 'antispam', icon: '🛡️', label: 'Антиспам' },
  { id: 'ads', icon: '📣', label: 'Реклама', globalOnly: true },
];

const TABS = [
  { id: 'system', group: 'main', icon: '⚙️', label: 'Бот и доступ', globalOnly: true },
  { id: 'rules', group: 'main', icon: '📜', label: 'Правила и приветствие' },
  { id: 'logs', group: 'main', icon: '🗂️', label: 'Журнал' },
  { id: 'links', group: 'antispam', icon: '🔗', label: 'Ссылки' },
  { id: 'words', group: 'antispam', icon: '🚫', label: 'Стоп-слова' },
  { id: 'antiflood', group: 'antispam', icon: '🌊', label: 'Антифлуд и дубли' },
  { id: 'text', group: 'antispam', icon: '🔠', label: 'КАПС, эмодзи, пересылки' },
  { id: 'captcha', group: 'antispam', icon: '🤖', label: 'Капча' },
  { id: 'newbies', group: 'antispam', icon: '🧪', label: 'Новички и базы' },
  { id: 'warnings', group: 'antispam', icon: '⚠️', label: 'Предупреждения' },
  { id: 'ads', group: 'ads', icon: '📣', label: 'Посты и расписание', globalOnly: true },
];

const SETTINGS_TABS = ['rules', 'links', 'words', 'antiflood', 'text', 'captcha', 'newbies', 'warnings'];

function makeSysDraft(system) {
  return {
    botToken: '',
    webhookSecret: '',
    setupSecret: '',
    casApiKey: '',
    newPassword: '',
    newPasswordConfirm: '',
    adminIds: (system?.adminIds || []).join('\n'),
    appUrl: system?.appUrlPanel || '',
  };
}

function randomSecretHex() {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let initPromise = null;

/**
 * Однократная инициализация Telegram Mini App: WebApp.ready + вход по initData.
 * Кэшируется промисом, чтобы React StrictMode не отправлял initData дважды.
 */
function initOnce() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    let authError = '';
    let preferredChat = null;
    try {
      if (typeof window !== 'undefined' && window.Telegram?.WebApp) {
        try {
          window.Telegram.WebApp.ready();
          window.Telegram.WebApp.expand?.();
        } catch {
          /* ignore */
        }
      }
      const params = new URLSearchParams(window.location.search);
      preferredChat = params.get('chat');
      const initData = window.Telegram?.WebApp?.initData || '';

      if (initData) {
        try {
          const res = await fetch('/api/auth/telegram', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData }),
          });
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            authError = data.error || 'Не удалось войти через Telegram.';
          }
        } catch {
          authError = 'Ошибка сети при входе через Telegram.';
        }
      }
    } catch {
      authError = 'Не удалось инициализировать панель.';
    }
    return { authError, preferredChat };
  })();
  return initPromise;
}

function NoChatsBlock({ onOpenSystem }) {
  return (
    <div className="empty-block">
      <div className="empty-icon">👥</div>
      <h2>Бот пока не добавлен в чаты</h2>
      <p>
        Добавьте бота в группу и выдайте ему права администратора (удаление сообщений, ограничение
        участников, закрепление сообщений). После этого чат появится в списке слева.
      </p>
      <p>
        Токен бота, секреты и доступ настраиваются на вкладке{' '}
        <button type="button" className="link-btn" onClick={onOpenSystem}>
          «Бот и доступ»
        </button>
        .
      </p>
    </div>
  );
}

export default function AdminApp() {
  const [phase, setPhase] = useState('checking');
  const [user, setUser] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [chatData, setChatData] = useState(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState('overview');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [notices, setNotices] = useState([]);

  const [setupRequired, setSetupRequired] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);

  const [system, setSystem] = useState(null);
  const [sysDraft, setSysDraft] = useState(null);
  const [webhookBusy, setWebhookBusy] = useState(false);

  const systemRef = useRef(system);
  systemRef.current = system;

  const chatDirty = Boolean(draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings));
  const sysDirty = Boolean(
    system &&
      sysDraft &&
      (Boolean(
        sysDraft.botToken ||
          sysDraft.webhookSecret ||
          sysDraft.setupSecret ||
          sysDraft.casApiKey ||
          sysDraft.newPassword ||
          sysDraft.newPasswordConfirm
      ) ||
        sysDraft.adminIds !== (system.adminIds || []).join('\n') ||
        (sysDraft.appUrl || '') !== (system.appUrlPanel || ''))
  );
  const dirty = chatDirty || sysDirty;

  const showToast = (message, kind = 'ok') => setToast({ message, kind, id: Date.now() });

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  async function loadSystem() {
    try {
      const res = await fetch('/api/admin/system', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setSystem(null);
        setSysDraft(null);
        return null;
      }
      setSystem(data.system);
      setSysDraft(makeSysDraft(data.system));
      return data.system;
    } catch {
      setSystem(null);
      setSysDraft(null);
      return null;
    }
  }

  async function refreshSystem() {
    try {
      const res = await fetch('/api/admin/system', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (res.status === 401 || res.status === 403) {
          showToast(data.error || 'Доступ к настройкам бота потерян', 'error');
        } else {
          showToast(data.error || 'Не удалось обновить статус', 'error');
        }
        return;
      }
      const currentSystem = systemRef.current;
      setSystem(data.system);
      setSysDraft((prev) => {
        if (!prev || !currentSystem) return makeSysDraft(data.system);
        const hadEdits =
          Boolean(
            prev.botToken ||
              prev.webhookSecret ||
              prev.setupSecret ||
              prev.casApiKey ||
              prev.newPassword ||
              prev.newPasswordConfirm
          ) ||
          prev.adminIds !== (currentSystem.adminIds || []).join('\n') ||
          (prev.appUrl || '') !== (currentSystem.appUrlPanel || '');
        return hadEdits ? prev : makeSysDraft(data.system);
      });
    } catch {
      showToast('Ошибка сети при обновлении статуса', 'error');
    }
  }

  async function loadMe(preferredChatId = null) {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setUser(null);
        setChats([]);
        setActiveChatId(null);
        setChatData(null);
        setDraft(null);
        setSystem(null);
        setSysDraft(null);
        setShowLoginForm(false);
        setSetupRequired(Boolean(data.setupRequired));
        setPhase('login');
        if (!data.setupRequired) {
          setNotices((prev) => (prev.length ? prev : [data.error || 'Не авторизован.']));
        }
        return;
      }
      if (!res.ok || !data.ok) {
        setUser(null);
        setPhase('login');
        setNotices((prev) => [...prev, data.error || 'Не удалось получить данные сессии.']);
        return;
      }
      const list = data.chats || [];
      setUser(data.user);
      setChats(list);
      setSetupRequired(false);
      setShowLoginForm(false);
      if (data.user.global) await loadSystem();
      else {
        setSystem(null);
        setSysDraft(null);
      }
      setPhase('ready');

      const params = new URLSearchParams(window.location.search);
      const want = preferredChatId ?? params.get('chat');
      const found =
        list.find((c) => String(c.id) === String(want)) ||
        list.find((c) => c.active !== false) ||
        list[0];
      if (found) {
        setActiveChatId(found.id);
      } else {
        setActiveChatId(null);
        setChatData(null);
        setDraft(null);
        if (data.user.global && list.length === 0) setTab('system');
      }
    } catch {
      setUser(null);
      setPhase('login');
      setNotices((prev) => [...prev, 'Ошибка сети при проверке авторизации.']);
    }
  }

  // Первичная инициализация: вход по initData Telegram WebApp
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { authError, preferredChat } = await initOnce();
        if (!active) return;
        if (authError) {
          setNotices((prev) => (prev.includes(authError) ? prev : [...prev, authError]));
        }
        await loadMe(preferredChat);
      } catch {
        if (active) {
          setPhase('login');
          setNotices((prev) => [...prev, 'Не удалось инициализировать панель.']);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Загрузка выбранного чата
  useEffect(() => {
    if (phase !== 'ready' || !activeChatId) return undefined;
    let cancelled = false;
    (async () => {
      setChatLoading(true);
      try {
        const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Не удалось загрузить чат', 'error');
          setChatData(null);
          setDraft(null);
          return;
        }
        setChatData(data.chat);
        setDraft(data.chat.settings);
      } catch {
        if (!cancelled) showToast('Ошибка сети при загрузке чата', 'error');
      } finally {
        if (!cancelled) setChatLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeChatId]);

  const setField = (path, value) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const keys = path.split('.');
      let cur = next;
      for (let i = 0; i < keys.length - 1; i++) cur = cur[keys[i]];
      cur[keys[keys.length - 1]] = value;
      return next;
    });
  };

  const setSysField = (key, value) => {
    setSysDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const generateSecret = (field) => {
    setSysDraft((prev) => (prev ? { ...prev, [field]: randomSecretHex() } : prev));
  };

  const selectChat = (id) => {
    setSidebarOpen(false);
    if (String(id) === String(activeChatId)) return;
    if (dirty && !window.confirm('Есть несохранённые изменения. Переключить чат без сохранения?')) {
      return;
    }
    setChatData(null);
    setDraft(null);
    setActiveChatId(id);
    setTab((prev) => (prev === 'system' || prev === 'overview' ? 'overview' : prev));
  };

  const resetChanges = () => {
    if (chatData) setDraft(chatData.settings);
    if (system) setSysDraft(makeSysDraft(system));
  };

  const save = async () => {
    if (saving) return;
    if (sysDirty && sysDraft) {
      if (sysDraft.newPassword || sysDraft.newPasswordConfirm) {
        if (sysDraft.newPassword.length < 8) {
          showToast('Пароль должен быть не короче 8 символов', 'error');
          setTab('system');
          return;
        }
        if (sysDraft.newPassword !== sysDraft.newPasswordConfirm) {
          showToast('Пароли не совпадают', 'error');
          setTab('system');
          return;
        }
      }
    }
    setSaving(true);
    try {
      let savedSystem = null;
      if (sysDirty && system && sysDraft) {
        const payload = {
          adminIds: sysDraft.adminIds,
          appUrl: sysDraft.appUrl,
        };
        if (sysDraft.botToken.trim()) payload.botToken = sysDraft.botToken.trim();
        if (sysDraft.webhookSecret.trim()) payload.webhookSecret = sysDraft.webhookSecret.trim();
        if (sysDraft.setupSecret.trim()) payload.setupSecret = sysDraft.setupSecret.trim();
        if (sysDraft.casApiKey.trim()) payload.casApiKey = sysDraft.casApiKey.trim();
        if (sysDraft.newPassword) payload.newPassword = sysDraft.newPassword;

        const res = await fetch('/api/admin/system', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Не удалось сохранить настройки бота', 'error');
          setTab('system');
          return;
        }
        setSystem(data.system);
        setSysDraft(makeSysDraft(data.system));
        savedSystem = data;
      }

      if (chatDirty && draft && activeChatId) {
        const res = await fetch(`/api/admin/chats/${activeChatId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: draft }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Не удалось сохранить настройки чата', 'error');
          return;
        }
        setDraft(data.settings);
        setChatData((prev) => (prev ? { ...prev, settings: data.settings } : prev));
      }

      if (savedSystem) {
        const wr = savedSystem.webhookResult;
        if (wr && wr.ok) {
          showToast('Настройки сохранены, вебхук применён');
        } else if (wr && !wr.skipped && wr.message) {
          showToast(`Настройки сохранены, но вебхук не применён: ${wr.message}`, 'error');
        } else {
          showToast('Настройки бота сохранены');
        }
      } else {
        showToast('Настройки сохранены');
      }
    } catch {
      showToast('Ошибка сети при сохранении', 'error');
    } finally {
      setSaving(false);
    }
  };

  const applyWebhook = async () => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const res = await fetch('/api/admin/system/webhook', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.system) setSystem(data.system);
      if (res.ok && data.ok) {
        showToast('Вебхук применён');
      } else {
        showToast(data.error || 'Не удалось применить вебхук', 'error');
      }
    } catch {
      showToast('Ошибка сети при применении вебхука', 'error');
    } finally {
      setWebhookBusy(false);
    }
  };

  const removeInactiveChat = async () => {
    if (!chatData || !activeChatId) return;
    const title = chatData.info.title || 'Без названия';
    const id = chatData.info.id;
    if (
      !window.confirm(
        `Удалить чат «${title}» (ID ${id}) из списка? Его настройки, статистика и журнал будут удалены без возможности восстановления.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Не удалось удалить чат', 'error');
        return;
      }
      setChatData(null);
      setDraft(null);
      setActiveChatId(null);
      showToast('Чат удалён из списка');
      await loadMe();
    } catch {
      showToast('Ошибка сети при удалении чата', 'error');
    }
  };

  const refreshChat = async () => {
    if (!activeChatId) return;
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Не удалось обновить данные', 'error');
        return;
      }
      if (!chatDirty) setDraft(data.chat.settings);
      setChatData(data.chat);
    } catch {
      showToast('Ошибка сети при обновлении', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setUser(null);
    setChats([]);
    setActiveChatId(null);
    setChatData(null);
    setDraft(null);
    setSystem(null);
    setSysDraft(null);
    setNotices([]);
    setSidebarOpen(false);
    setTab('overview');
    setPhase('login');
  };

  const handleLoggedIn = async () => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
  };

  const handleSetupDone = async (result) => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
    if (result?.webhookResult?.ok) {
      showToast('Настройка завершена, вебхук применён');
    } else if (result?.webhookResult && !result.webhookResult.skipped && result.webhookResult.message) {
      showToast(`Панель настроена. Вебхук: ${result.webhookResult.message}`, 'error');
    } else {
      showToast('Панель настроена');
    }
  };

  if (phase === 'checking') {
    return (
      <div className="full-center">
        <div className="spinner" />
        <div className="full-center-text">Проверка доступа…</div>
      </div>
    );
  }

  if (phase === 'login') {
    if (setupRequired && !showLoginForm) {
      return (
        <SetupScreen
          onDone={handleSetupDone}
          onSwitchToLogin={() => setShowLoginForm(true)}
        />
      );
    }
    return <LoginScreen onLoggedIn={handleLoggedIn} notice={notices[0]} />;
  }

  const visibleTabs = TABS.filter((t) => !t.globalOnly || user?.global);
  const visibleGroups = GROUPS.filter((g) => !g.globalOnly || user?.global);
  const activeTab = tab === 'overview' || visibleTabs.some((t) => t.id === tab) ? tab : 'overview';
  const activeGroup =
    activeTab === 'overview' ? null : visibleTabs.find((t) => t.id === activeTab)?.group || null;
  const groupTabs = activeGroup ? visibleTabs.filter((t) => t.group === activeGroup) : [];
  const openGroup = (groupId) => {
    const tabs = visibleTabs.filter((t) => t.group === groupId);
    if (!tabs.length) return;
    if (activeGroup === groupId && tabs.some((t) => t.id === activeTab)) return;
    setTab(tabs[0].id);
  };
  const renderTabs = Boolean(draft && chatData) || Boolean(user?.global && system);
  const onSystemTab = activeTab === 'system' && Boolean(user?.global);
  const showChatChrome = Boolean(draft && chatData) || (Boolean(user?.global) && Boolean(system));
  const noChats = !draft || !chatData;

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-logo">🛡️</div>
          <div>
            <div className="brand-name">AntiSpam Bot</div>
            <div className="brand-sub">панель управления</div>
          </div>
        </div>

        <div className="side-label">
          Чаты <span className="side-count">{chats.length}</span>
        </div>
        <div className="chat-list">
          {!chats.length && <div className="side-empty">Бот пока не добавлен ни в один чат.</div>}
          {chats.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chat-item ${String(c.id) === String(activeChatId) ? 'active' : ''}`}
              onClick={() => selectChat(c.id)}
            >
              <span className="chat-avatar">{c.type === 'channel' ? '📢' : '👥'}</span>
              <span className="chat-meta">
                <span className="chat-title">{c.title}</span>
                <span className="chat-sub">{c.active ? `ID ${c.id}` : 'бот не в чате'}</span>
              </span>
              {!c.active && <span className="badge-off">off</span>}
            </button>
          ))}
        </div>

        <div className="sidebar-foot">
          <div className="user-chip">
            <span className="user-avatar">
              {(user?.name || '?').trim().slice(0, 1).toUpperCase()}
            </span>
            <div className="user-meta">
              <div className="user-name">{user?.name}</div>
              <div className="user-role">
                {user?.via === 'password'
                  ? 'Администратор (пароль)'
                  : user?.global
                    ? 'Администратор бота'
                    : 'Администратор чата'}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            Выйти
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="head-wrap">
          <header className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="btn btn-ghost icon-btn mobile-menu"
                onClick={() => setSidebarOpen(true)}
                aria-label="Открыть список чатов"
              >
                ☰
              </button>
              {onSystemTab ? (
                <div className="page-heading">
                  <h1 className="page-title">Настройки бота</h1>
                  <div className="page-sub">Токен, секреты, доступ и вебхук</div>
                </div>
              ) : chatData && !noChats ? (
                <div className="page-heading">
                  <h1 className="page-title">{chatData.info.title}</h1>
                  <div className="page-sub">
                    ID: <code>{chatData.info.id}</code>
                    {chatData.info.username ? ` · @${chatData.info.username}` : ''} ·{' '}
                    {chatData.info.active ? 'бот в чате' : 'бот не в чате'}
                  </div>
                </div>
              ) : (
                <div className="page-heading">
                  <h1 className="page-title">Панель управления</h1>
                  <div className="page-sub">Выберите чат в списке слева</div>
                </div>
              )}
            </div>
            <div className="topbar-actions">
              {chatData && chatData.info.active === false && user?.global && (
                <button
                  type="button"
                  className="btn btn-ghost btn-danger-ghost"
                  onClick={removeInactiveChat}
                >
                  Удалить из списка
                </button>
              )}
              {dirty && <span className="unsaved">● не сохранено</span>}
              {showChatChrome && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetChanges}
                    disabled={!dirty || saving}
                  >
                    Сбросить
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={save}
                    disabled={!dirty || saving}
                  >
                    {saving ? 'Сохранение…' : 'Сохранить'}
                  </button>
                </>
              )}
            </div>
            {renderTabs && (
              <button
                type="button"
                className={`btn overview-btn ${activeTab === 'overview' ? 'is-active' : ''}`}
                onClick={() => setTab('overview')}
                aria-current={activeTab === 'overview' ? 'page' : undefined}
              >
                <span className="tab-icon" aria-hidden="true">
                  📊
                </span>
                Обзор
              </button>
            )}
          </header>
        </div>

        {notices.length > 0 && (
          <div className="page-alert">
            <div className="alert alert-warn">
              <span>{notices[0]}</span>
              <button type="button" className="alert-close" onClick={() => setNotices([])}>
                ✕
              </button>
            </div>
          </div>
        )}

        {chatData && chatData.info.active === false && (
          <div className="page-alert">
            <div className="alert alert-warn">
              <span>
                ⚠️ Бот сейчас не находится в этом чате. Обычно так бывает после превращения группы
                в супергруппу: у чата сменился ID, и актуальная запись — в списке слева (ID вида{' '}
                <code>-100…</code>). Настройки, статистика и журнал уже перенесены в актуальный
                чат; эту старую запись можно удалить
                {user?.global ? ' кнопкой «Удалить из списка» вверху справа' : ''}.
              </span>
            </div>
          </div>
        )}

        {renderTabs ? (
          <>
            <nav className="group-nav" aria-label="Разделы">
              {visibleGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`group-btn ${activeGroup === g.id ? 'active' : ''}`}
                  onClick={() => openGroup(g.id)}
                  aria-current={activeGroup === g.id ? 'true' : undefined}
                >
                  <span className="tab-icon" aria-hidden="true">
                    {g.icon}
                  </span>
                  <span>{g.label}</span>
                </button>
              ))}
            </nav>
            {activeGroup && groupTabs.length > 0 && (
              <nav className="section-nav" aria-label="Подразделы">
                {groupTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`section-btn ${activeTab === t.id ? 'active' : ''}`}
                    onClick={() => setTab(t.id)}
                    aria-current={activeTab === t.id ? 'page' : undefined}
                  >
                    <span className="tab-icon" aria-hidden="true">
                      {t.icon}
                    </span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </nav>
            )}
            <div className="content">
              {activeTab === 'system' &&
                (system && sysDraft ? (
                  <SystemTab
                    system={system}
                    sysDraft={sysDraft}
                    setSysField={setSysField}
                    onGenerateSecret={generateSecret}
                    onApplyWebhook={applyWebhook}
                    onRefresh={refreshSystem}
                    webhookBusy={webhookBusy}
                  />
                ) : (
                  <div className="empty-block">
                    <div className="empty-icon">⚠️</div>
                    <h2>Не удалось загрузить настройки бота</h2>
                    <p>
                      Проверьте подключение хранилища (Redis) и доступность приложения, затем
                      попробуйте ещё раз.
                    </p>
                    <div className="btn-row" style={{ justifyContent: 'center', marginTop: 14 }}>
                      <button type="button" className="btn btn-ghost" onClick={refreshSystem}>
                        Повторить
                      </button>
                    </div>
                  </div>
                ))}

              {activeTab === 'overview' &&
                (draft && chatData ? (
                  <OverviewTab chatData={chatData} draft={draft} setField={setField} onTab={setTab} />
                ) : (
                  <NoChatsBlock onOpenSystem={() => setTab('system')} />
                ))}

              {activeTab === 'logs' &&
                (draft && chatData ? (
                  <LogsTab logs={chatData.logs} onRefresh={refreshChat} loading={refreshing} />
                ) : (
                  <NoChatsBlock onOpenSystem={() => setTab('system')} />
                ))}

              {activeTab === 'ads' &&
                (user?.global ? (
                  draft && chatData ? (
                    <AdsTab chatId={chatData.info.id} chatTitle={chatData.info.title} />
                  ) : chatLoading ? (
                    <div className="loading-block">
                      <div className="spinner" />
                      <span>Загрузка чата…</span>
                    </div>
                  ) : (
                    <NoChatsBlock onOpenSystem={() => setTab('system')} />
                  )
                ) : null)}

              {SETTINGS_TABS.includes(activeTab) &&
                (draft ? (
                  <SettingsTabs tab={activeTab} draft={draft} setField={setField} />
                ) : (
                  <NoChatsBlock onOpenSystem={() => setTab('system')} />
                ))}
            </div>
          </>
        ) : chatLoading ? (
          <div className="loading-block">
            <div className="spinner" />
            <span>Загрузка чата…</span>
          </div>
        ) : !chats.length ? (
          <div className="content">
            <NoChatsBlock onOpenSystem={() => setTab('system')} />
          </div>
        ) : (
          <div className="content">
            <div className="empty-block">
              <h2>Выберите чат</h2>
              <p>Выберите чат в меню слева, чтобы настроить фильтры и посмотреть статистику.</p>
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div className={`toast toast-${toast.kind}`} role="status">
          {toast.message}
        </div>
      )}
    </div>
  );
}
