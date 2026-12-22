'use client';

import { useRef, useState } from 'react';
import { makeSysDraft, randomSecretHex } from './constants';

/**
 * Состояние и операции раздела «Основные → Бот и доступ»:
 * загрузка метаданных системы, черновик настроек, сохранение, вебхук.
 */
export default function useSystemSettings(showToast) {
  const [system, setSystem] = useState(null);
  const [sysDraft, setSysDraft] = useState(null);
  const [webhookBusy, setWebhookBusy] = useState(false);

  const systemRef = useRef(system);
  systemRef.current = system;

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

  const setSysField = (key, value) => {
    setSysDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const generateSecret = (field) => {
    setSysDraft((prev) => (prev ? { ...prev, [field]: randomSecretHex() } : prev));
  };

  const resetSystem = () => {
    if (system) setSysDraft(makeSysDraft(system));
  };

  const clearSystem = () => {
    setSystem(null);
    setSysDraft(null);
  };

  /** Сохраняет системные настройки, если есть изменения. Возвращает {ok, data} или {ok:false, error}. */
  async function saveSystem() {
    if (!sysDirty || !system || !sysDraft) return { ok: true, skipped: true };
    const payload = {
      adminIds: sysDraft.adminIds,
      appUrl: sysDraft.appUrl,
    };
    if (sysDraft.botToken.trim()) payload.botToken = sysDraft.botToken.trim();
    if (sysDraft.webhookSecret.trim()) payload.webhookSecret = sysDraft.webhookSecret.trim();
    if (sysDraft.setupSecret.trim()) payload.setupSecret = sysDraft.setupSecret.trim();
    if (sysDraft.casApiKey.trim()) payload.casApiKey = sysDraft.casApiKey.trim();
    if (sysDraft.newPassword) payload.newPassword = sysDraft.newPassword;

    try {
      const res = await fetch('/api/admin/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Не удалось сохранить настройки бота' };
      }
      setSystem((prev) => ({ ...(prev || {}), ...data.system }));
      setSysDraft(makeSysDraft(data.system));
      return { ok: true, data };
    } catch {
      return { ok: false, error: 'Ошибка сети при сохранении настроек бота' };
    }
  }

  const applyWebhook = async () => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const res = await fetch('/api/admin/system/webhook', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.system) setSystem((prev) => ({ ...(prev || {}), ...data.system }));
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

  return {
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
  };
}
