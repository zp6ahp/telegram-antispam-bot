'use client';

import { useRef, useState } from 'react';
import { fetchSystem, putSystem, applyWebhookRequest } from './systemApi';
import { makeSysDraft, hasSystemDraftEdits, buildSystemPayload } from './systemDraft';
import { useI18n } from '../i18n/I18nProvider';

/** API-действия системных настроек: загрузка, обновление, сохранение, вебхук. */
export default function useSystemActions(/** @type {any} */ { system, sysDraft, setSystem, setSysDraft, showToast }) {
  const { t } = useI18n();
  const [webhookBusy, setWebhookBusy] = useState(false);
  const systemRef = useRef(system);
  systemRef.current = system;
  const sysDraftRef = useRef(sysDraft);
  sysDraftRef.current = sysDraft;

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
      if (result.network) showToast(t('toast.systemRefreshNetwork'), 'error');
      else if (result.status === 401 || result.status === 403) {
        showToast(result.data.error || t('toast.systemAccessLost'), 'error');
      } else {
        showToast(result.data.error || t('toast.systemRefreshFailed'), 'error');
      }
      return;
    }
    const currentSystem = systemRef.current;
    setSystem(result.data.system);
    setSysDraft((/** @type {any} */ prev) => {
      if (!prev || !currentSystem) return makeSysDraft(result.data.system);
      return hasSystemDraftEdits(prev, currentSystem) ? prev : makeSysDraft(result.data.system);
    });
  }

  /** Сохраняет системные настройки, если есть изменения. Возвращает {ok, data} или {ok:false, error}. */
  async function saveSystem() {
    const currentSystem = systemRef.current;
    const draft = sysDraftRef.current;
    if (!hasSystemDraftEdits(draft, currentSystem)) return { ok: true, skipped: true };
    const result = await putSystem(buildSystemPayload(draft));
    if (!result.ok) {
      return {
        ok: false,
        error: result.network
          ? t('toast.systemSaveNetwork')
          : result.data.error || t('toast.systemSaveFailed'),
      };
    }
    setSystem((/** @type {any} */ prev) => ({ ...(prev || {}), ...result.data.system }));
    setSysDraft(makeSysDraft(result.data.system));
    return { ok: true, data: result.data };
  }

  const applyWebhook = async () => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const result = await applyWebhookRequest();
      if (result.data.system) setSystem((/** @type {any} */ prev) => ({ ...(prev || {}), ...result.data.system }));
      if (result.ok) showToast(t('toast.webhookApplied'));
      else if (result.network) showToast(t('toast.webhookNetwork'), 'error');
      else showToast(result.data.error || t('toast.webhookFailed'), 'error');
    } finally {
      setWebhookBusy(false);
    }
  };

  return { webhookBusy, loadSystem, refreshSystem, saveSystem, applyWebhook };
}
