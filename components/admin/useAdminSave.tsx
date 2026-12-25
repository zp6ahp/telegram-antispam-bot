'use client';
import type { AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbShowToast, AsbSysDraft, AsbSystemView } from '@/types/ui.ts';

import { useState, type Dispatch, type SetStateAction } from 'react';
import type { AsbWebhookResult } from '@/types/ui.ts';
import { useI18n } from '../i18n/I18nProvider';

interface UseAdminSaveInput {
  sysDirty: boolean;
  sysDraft: AsbSysDraft | null;
  saveSystem: () => Promise<
    { ok: true; skipped?: boolean; data?: { system: AsbSystemView; webhookResult?: AsbWebhookResult } } | { ok: false; error: string }
  >;
  chatDirty: boolean;
  draft: AsbSettings | null;
  activeChatId: string | number | null;
  setDraft: Dispatch<SetStateAction<AsbSettings | null>>;
  setChatData: Dispatch<SetStateAction<AsbChatData | null>>;
  showToast: AsbShowToast;
  setTab: Dispatch<SetStateAction<string>>;
}

/**
 * Сохранение изменений: системные настройки (если изменены) и настройки активного чата.
 */
export default function useAdminSave({
  sysDirty,
  sysDraft,
  saveSystem,
  chatDirty,
  draft,
  activeChatId,
  setDraft,
  setChatData,
  showToast,
  setTab,
}: UseAdminSaveInput) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);

  const save = async (): Promise<void> => {
    if (saving) return;
    if (sysDirty && sysDraft) {
      if (sysDraft.newPassword || sysDraft.newPasswordConfirm) {
        if (sysDraft.newPassword.length < 8) {
          showToast(t('toast.passwordShort'), 'error');
          setTab('system');
          return;
        }
        if (sysDraft.newPassword !== sysDraft.newPasswordConfirm) {
          showToast(t('toast.passwordMismatch'), 'error');
          setTab('system');
          return;
        }
      }
    }
    setSaving(true);
    try {
      let savedSystem: { system: AsbSystemView; webhookResult?: AsbWebhookResult } | null = null;
      if (sysDirty) {
        const result = await saveSystem();
        if (!result.ok) {
          showToast(result.error, 'error');
          setTab('system');
          return;
        }
        if (!result.skipped) savedSystem = result.data || null;
      }

      if (chatDirty && draft && activeChatId) {
        const res = await fetch(`/api/admin/chats/${activeChatId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: draft }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          showToast(data.error || t('toast.chatSaveFailed'), 'error');
          return;
        }
        setDraft(data.settings as AsbSettings);
        setChatData((prev) => (prev ? { ...prev, settings: data.settings as AsbSettings } : prev));
      }

      if (savedSystem) {
        const wr = savedSystem.webhookResult;
        if (wr && wr.ok) {
          showToast(t('toast.savedWebhookApplied'));
        } else if (wr && !wr.skipped && wr.message) {
          showToast(t('toast.savedWebhookFailed', { message: wr.message }), 'error');
        } else {
          showToast(t('toast.systemSaved'));
        }
      } else {
        showToast(t('toast.saved'));
      }
    } catch {
      showToast(t('toast.saveNetworkError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return { saving, save };
}
