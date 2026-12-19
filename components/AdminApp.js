'use client';

import { useEffect, useState } from 'react';
import LoginScreen from './LoginScreen';
import OverviewTab from './OverviewTab';
import SettingsTabs from './SettingsTabs';
import LogsTab from './LogsTab';

const TABS = [
  { id: 'overview', icon: '📊', label: 'Обзор' },
  { id: 'links', icon: '🔗', label: 'Ссылки' },
  { id: 'words', icon: '🚫', label: 'Стоп-слова' },
  { id: 'antiflood', icon: '🌊', label: 'Антифлуд' },
  { id: 'text', icon: '🔠', label: 'КАПС и эмодзи' },
  { id: 'captcha', icon: '🤖', label: 'Капча' },
  { id: 'warnings', icon: '⚠️', label: 'Предупреждения' },
  { id: 'logs', icon: '📜', label: 'Журнал' },
];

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

  const dirty = Boolean(draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings));

  const showToast = (message, kind = 'ok') => setToast({ message, kind, id: Date.now() });

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(timer);
  }, [toast]);

  async function loadMe(preferredChatId = null) {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.status === 401) {
        setUser(null);
        setChats([]);
        setActiveChatId(null);
        setPhase('login');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setUser(null);
        setPhase('login');
        setNotices((prev) => [...prev, data.error || 'Не удалось получить данные сессии.']);
        return;
      }
      const list = data.chats || [];
      setUser(data.user);
      setChats(list);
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
      }
    } catch {
      setUser(null);
      setPhase('login');
      setNotices((prev) => [...prev, 'Ошибка сети при проверке авторизации.']);
    }
  }

  // Первичная инициализация: вход по токену из /settings или по initData Telegram WebApp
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

  const selectChat = (id) => {
    setSidebarOpen(false);
    if (String(id) === String(activeChatId)) return;
    if (dirty && !window.confirm('Есть несохранённые изменения. Переключить чат без сохранения?')) {
      return;
    }
    setChatData(null);
    setDraft(null);
    setActiveChatId(id);
  };

  const save = async () => {
    if (!draft || !activeChatId || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/chats/${activeChatId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: draft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showToast(data.error || 'Не удалось сохранить настройки', 'error');
        return;
      }
      setDraft(data.settings);
      setChatData((prev) => (prev ? { ...prev, settings: data.settings } : prev));
      showToast('Настройки сохранены');
    } catch {
      showToast('Ошибка сети при сохранении', 'error');
    } finally {
      setSaving(false);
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
      if (!dirty) setDraft(data.chat.settings);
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
    setNotices([]);
    setSidebarOpen(false);
    setPhase('login');
  };

  const handleLoggedIn = async () => {
    setNotices([]);
    setPhase('checking');
    await loadMe();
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
    return <LoginScreen onLoggedIn={handleLoggedIn} notice={notices[0]} />;
  }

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
                  ? 'Вход по паролю'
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
              {chatData ? (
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
              {dirty && <span className="unsaved">● не сохранено</span>}
              {draft && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setDraft(chatData.settings)}
                  disabled={!dirty || saving}
                >
                  Сбросить
                </button>
              )}
              {draft && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={save}
                  disabled={!dirty || saving}
                >
                  {saving ? 'Сохранение…' : 'Сохранить'}
                </button>
              )}
            </div>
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

        {draft && chatData ? (
          <>
            <nav className="tabs" aria-label="Разделы настроек">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`tab ${tab === t.id ? 'active' : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  <span className="tab-icon">{t.icon}</span> {t.label}
                </button>
              ))}
            </nav>
            <div className="content">
              {tab === 'overview' && (
                <OverviewTab chatData={chatData} draft={draft} setField={setField} onTab={setTab} />
              )}
              {tab === 'logs' && (
                <LogsTab logs={chatData.logs} onRefresh={refreshChat} loading={refreshing} />
              )}
              {!['overview', 'logs'].includes(tab) && (
                <SettingsTabs tab={tab} draft={draft} setField={setField} />
              )}
            </div>
          </>
        ) : !chats.length ? (
          <div className="content">
            <div className="empty-block">
              <div className="empty-icon">👥</div>
              <h2>Бот пока не добавлен в чаты</h2>
              <p>
                Добавьте бота в группу и выдайте ему права администратора (удаление сообщений,
                ограничение участников, закрепление сообщений). После этого чат появится в списке
                слева.
              </p>
              <p>
                Затем откройте панель заново командой <code>/admin</code> в личном чате с ботом или
                обновите страницу.
              </p>
            </div>
          </div>
        ) : chatLoading ? (
          <div className="loading-block">
            <div className="spinner" />
            <span>Загрузка чата…</span>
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
