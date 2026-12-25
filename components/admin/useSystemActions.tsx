'use client';
import type { AsbShowToast, AsbSysDraft, AsbSystemView, AsbWebhookResult } from '@/types/ui.ts';

import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { fetchSystem, putSystem, applyWebhookRequest } from './systemApi';
import { makeSysDraft, hasSystemDraftEdits, buildSystemPayload } from './systemDraft';
import { useI18n } from '../i18n/I18nProvider';

interface UseSystemActionsInput {
  system: AsbSystemView | null;
  sysDraft: AsbSysDraft | null;
  setSystem: Dispatch<SetStateAction<AsbSystemView | null>>;
  setSysDraft: Dispatch<SetStateAction<AsbSysDraft | null>>;
  showToast: AsbShowToast;
}

/** API-действия системных настроек: загрузка, обновление, сохранение, вебхук. */
export default function useSystemActions({ system, sysDraft, setSystem, setSysDraft, showToast }: UseSystemActionsInput) {
  const { t } = useI18n();
  const [webhookBusy, setWebhookBusy] = useState(false);
  const systemRef = useRef(system);
  systemRef.current = system;
  const sysDraftRef = useRef(sysDraft);
  sysDraftRef.current = sysDraft;

  async function loadSystem(): Promise<AsbSystemView | null> {
    const result = await fetchSystem();
    if (!result.ok) {
      setSystem(null);
      setSysDraft(null);
      return null;
    }
    const loaded = result.data.system as AsbSystemView;
    setSystem(loaded);
    setSysDraft(makeSysDraft(loaded));
    return loaded;
  }

  async function refreshSystem(): Promise<void> {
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
    const loaded = result.data.system as AsbSystemView;
    setSystem(loaded);
    setSysDraft((prev) => {
      if (!prev || !currentSystem) return makeSysDraft(loaded);
      return hasSystemDraftEdits(prev, currentSystem) ? prev : makeSysDraft(loaded);
    });
  }

  /** Сохраняет системные настройки, если есть изменения. Возвращает {ok, data} или {ok:false, error}. */
  async function saveSystem(): Promise<
    { ok: true; skipped?: boolean; data?: { system: AsbSystemView; webhookResult?: AsbWebhookResult } } | { ok: false; error: string }
  > {
    const currentSystem = systemRef.current;
    const draft = sysDraftRef.current;
    if (!hasSystemDraftEdits(draft, currentSystem)) return { ok: true, skipped: true };
    const result = await putSystem(buildSystemPayload(draft as AsbSysDraft));
    if (!result.ok) {
      return {
        ok: false,
        error: result.network
          ? t('toast.systemSaveNetwork')
          : result.data.error || t('toast.systemSaveFailed'),
      };
    }
    const saved = result.data.system as AsbSystemView;
    setSystem((prev) => ({ ...(prev || {}), ...saved }) as AsbSystemView);
    setSysDraft(makeSysDraft(saved));
    return {
      ok: true,
      data: { system: saved, webhookResult: result.data.webhookResult as AsbWebhookResult | undefined },
    };
  }

  const applyWebhook = async (): Promise<void> => {
    if (webhookBusy) return;
    setWebhookBusy(true);
    try {
      const result = await applyWebhookRequest();
      if (result.data.system) {
        const saved = result.data.system as AsbSystemView;
        setSystem((prev) => ({ ...(prev || {}), ...saved }) as AsbSystemView);
      }
      if (result.ok) showToast(t('toast.webhookApplied'));
      else if (result.network) showToast(t('toast.webhookNetwork'), 'error');
      else showToast(result.data.error || t('toast.webhookFailed'), 'error');
    } finally {
      setWebhookBusy(false);
    }
  };

  return { webhookBusy, loadSystem, refreshSystem, saveSystem, applyWebhook };
}
