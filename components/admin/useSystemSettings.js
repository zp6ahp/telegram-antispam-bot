'use client';

import { useState } from 'react';
import { randomSecretHex } from './constants';
import { makeSysDraft, hasSystemDraftEdits } from './systemDraft';
import useSystemActions from './useSystemActions';

/**
 * Состояние раздела «Основные → Бот и доступ»: метаданные системы, черновик
 * настроек и операции с ним. API-действия вынесены в useSystemActions,
 * чистые helpers — в systemDraft.js.
 */
export default function useSystemSettings(showToast) {
  const [system, setSystem] = useState(null);
  const [sysDraft, setSysDraft] = useState(null);

  const { webhookBusy, loadSystem, refreshSystem, saveSystem, applyWebhook } = useSystemActions({
    system,
    sysDraft,
    setSystem,
    setSysDraft,
    showToast,
  });

  const sysDirty = hasSystemDraftEdits(sysDraft, system);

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
