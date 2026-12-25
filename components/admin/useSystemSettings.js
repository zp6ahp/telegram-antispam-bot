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
export default function useSystemSettings(/** @type {any} */ showToast) {
  const [system, setSystem] = useState(/** @type {any} */ (null));
  const [sysDraft, setSysDraft] = useState(/** @type {any} */ (null));

  const { webhookBusy, loadSystem, refreshSystem, saveSystem, applyWebhook } = useSystemActions({
    system,
    sysDraft,
    setSystem,
    setSysDraft,
    showToast,
  });

  const sysDirty = hasSystemDraftEdits(sysDraft, system);

  const setSysField = (/** @type {any} */ key, /** @type {any} */ value) => {
    setSysDraft((/** @type {any} */ prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const generateSecret = (/** @type {any} */ field) => {
    setSysDraft((/** @type {any} */ prev) => (prev ? { ...prev, [field]: randomSecretHex() } : prev));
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
