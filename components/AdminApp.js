'use client';

import { useEffect, useState } from 'react';
import LoginScreen from './LoginScreen';
import SetupScreen from './SetupScreen';
import Sidebar from './admin/Sidebar';
import Topbar from './admin/Topbar';
import { GroupNav, SectionNav } from './admin/Navigation';
import AdminContent from './admin/AdminContent';
import NoChatsBlock from './admin/NoChatsBlock';
import useSystemSettings from './admin/useSystemSettings';
import { GROUPS, TABS, makeSysDraft } from './admin/constants';
import { initOnce } from './admin/initOnce';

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

  const showToast = (message, kind = 'ok') => setToast({ message, kind, id: Date.now() });
  const {
    system,
    sysDraft,
    webhookBusy,
    sysDirty,
    loadSystem,
    refreshSystem,
    setSysField,
    generateSecret,
    resetSystem,
    clearSystem,
    saveSystem,
    applyWebhook,
  } = useSystemSettings(showToast);

  const chatDirty = Boolean(
    draft && chatData && JSON.stringify(draft) !== JSON.stringify(chatData.settings)
  );
  const dirty = chatDirty || sysDirty;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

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
        clearSystem();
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
      else clearSystem();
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
    resetSystem();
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
      if (sysDirty) {
        const result = await saveSystem();
        if (!result.ok) {
          showToast(result.error, 'error');
          setTab('system');
          return;
        }
        if (!result.skipped) savedSystem = result.data;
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
    clearSystem();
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
        <SetupScreen onDone={handleSetupDone} onSwitchToLogin={() => setShowLoginForm(true)} />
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
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={selectChat}
        user={user}
        onLogout={logout}
        open={sidebarOpen}
      />

      <main className="main">
        <div className="head-wrap">
          <Topbar
            activeTab={activeTab}
            onSystemTab={onSystemTab}
            chatData={chatData}
            noChats={noChats}
            user={user}
            dirty={dirty}
            saving={saving}
            showChatChrome={showChatChrome}
            renderTabs={renderTabs}
            onOpenSidebar={() => setSidebarOpen(true)}
            onRemoveInactive={removeInactiveChat}
            onReset={resetChanges}
            onSave={save}
            onOverview={() => setTab('overview')}
          />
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
            <GroupNav groups={visibleGroups} activeGroup={activeGroup} onOpen={openGroup} />
            {activeGroup && groupTabs.length > 0 && (
              <SectionNav tabs={groupTabs} activeTab={activeTab} onSelect={setTab} />
            )}
            <AdminContent
              activeTab={activeTab}
              user={user}
              system={system}
              sysDraft={sysDraft}
              webhookBusy={webhookBusy}
              chatData={chatData}
              draft={draft}
              chatLoading={chatLoading}
              refreshing={refreshing}
              onSetSysField={setSysField}
              onGenerateSecret={generateSecret}
              onApplyWebhook={applyWebhook}
              onRefreshSystem={refreshSystem}
              onSetField={setField}
              onTab={setTab}
              onRefreshChat={refreshChat}
            />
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
