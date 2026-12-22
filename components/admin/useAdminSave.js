'use client';

import { useState } from 'react';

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
}) {
  const [saving, setSaving] = useState(false);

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

  return { saving, save };
}
