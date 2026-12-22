'use client';

import { useRef, useState } from 'react';
import { makeSysDraft, randomSecretHex } from './constants';
import { fetchSystem, putSystem, applyWebhookRequest } from './systemApi';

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
    const result = await fetchSystem();
    if (!result.ok) {
      setSystem(null);
      setSysDraft(null);
      return null;
    }
    setSystem(result.data.system);
    setSysDraft(makeSysDraft(result.data.system));
    return result.data.system;
  }

  async function refreshSystem() {
    const result = await fetchSystem();
    if (!result.ok) {
      if (result.network) showToast('Ошибка сети при обновлении статуса', 'error');
      else if (result.status === 401 || result.status === 403) {
        showToast(result.data.error || 'Доступ к настройкам бота потерян', 'error');
      } else {
        showToast(result.data.error || 'Не удалось обновить статус', 'error');
      }
      return;
    }
    const currentSystem = systemRef.current;
    setSystem(result.data.system);
    setSysDraft((prev) => {
      if (!prev || !currentSystem) return makeSysDraft(result.data.system);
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
      return hadEdits ? prev : makeSysDraft(result.data.system);
    });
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

    const result = await putSystem(payload);
    if (!result.ok) {
      return {
        ok: false,
        error: result.network
          ? 'Ошибка сети при сохранении настроек бота'
          : result.data.error || 'Не удалось сохранить настройки бота',
      };
    }
    setSystem((prev) => ({ ...(prev || {}), ...result.data.system }));
    setSysDraft(makeSysDraft(result.data.system));
    return { ok: true, data: result.data };
  }

  const applyWebhook = async () => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const result = await applyWebhookRequest();
      if (result.data.system) setSystem((prev) => ({ ...(prev || {}), ...result.data.system }));
      if (result.ok) showToast('Вебхук применён');
      else if (result.network) showToast('Ошибка сети при применении вебхука', 'error');
      else showToast(result.data.error || 'Не удалось применить вебхук', 'error');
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
