'use client';

import { useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';

/**
 * Сохранение изменений: системные настройки (если изменены) и настройки активного чата.
 */
export default function useAdminSave(/** @type {any} */ {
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
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);

  const save = async () => {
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
          showToast(data.error || t('toast.chatSaveFailed'), 'error');
          return;
        }
        setDraft(data.settings);
        setChatData((/** @type {any} */ prev) => (prev ? { ...prev, settings: data.settings } : prev));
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
