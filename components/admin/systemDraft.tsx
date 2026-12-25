import type { AsbSysDraft, AsbSystemView } from '@/types/ui.ts';
import { makeSysDraft } from './constants';

export { makeSysDraft };

/** Есть ли в черновике системных настроек незаполненные секретные поля. */
export function hasSecretDraft(draft: Partial<AsbSysDraft> | null | undefined): boolean {
  return Boolean(
    draft &&
      (draft.botToken ||
        draft.webhookSecret ||
        draft.setupSecret ||
        draft.casApiKey ||
        draft.newPassword ||
        draft.newPasswordConfirm)
  );
}

/** Отличается ли черновик системных настроек от сохранённой конфигурации. */
export function hasSystemDraftEdits(
  draft: Partial<AsbSysDraft> | null | undefined,
  system: Partial<AsbSystemView> | null | undefined
): boolean {
  if (!draft || !system) return false;
  return (
    hasSecretDraft(draft) ||
    draft.adminIds !== (system.adminIds || []).join('\n') ||
    (draft.appUrl || '') !== (system.appUrlPanel || '')
  );
}

/** Формирует payload для PUT /api/admin/system (пустые секреты не отправляются). */
export function buildSystemPayload(draft: AsbSysDraft): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    adminIds: draft.adminIds,
    appUrl: draft.appUrl,
  };
  if ((draft.botToken || '').trim()) payload.botToken = draft.botToken.trim();
  if ((draft.webhookSecret || '').trim()) payload.webhookSecret = draft.webhookSecret.trim();
  if ((draft.setupSecret || '').trim()) payload.setupSecret = draft.setupSecret.trim();
  if ((draft.casApiKey || '').trim()) payload.casApiKey = draft.casApiKey.trim();
  if (draft.newPassword) payload.newPassword = draft.newPassword;
  return payload;
}
