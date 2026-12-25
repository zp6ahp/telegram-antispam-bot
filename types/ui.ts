// UI-типы React-компонентов панели.
import type {
  AsbAd,
  AsbChatInfo,
  AsbChatStats,
  AsbCronHeartbeat,
  AsbLogEntry,
  AsbPublicSystemInfo,
  AsbSettings,
} from './domain.ts';

export type AsbToastKind = 'ok' | 'error';

export interface AsbToastData {
  message: string;
  kind?: string;
  id: number;
}

export type AsbShowToast = (message: string, kind?: string) => void;

export type AsbFieldValue = string | number | boolean | string[] | null | undefined;
export type AsbSetField = (path: string, value: AsbFieldValue) => void;
export type AsbSetSysField = (key: string, value: string) => void;
export type AsbSetDraftField = (key: string, value: string | number | boolean | number[]) => void;

export interface AsbSysDraft {
  botToken: string;
  webhookSecret: string;
  setupSecret: string;
  casApiKey: string;
  newPassword: string;
  newPasswordConfirm: string;
  adminIds: string;
  appUrl: string;
}

export interface AsbChatData {
  info: AsbChatInfo;
  settings: AsbSettings;
  stats?: AsbChatStats;
  logs?: AsbLogEntry[];
}

export interface AsbChatSummary {
  id: number;
  title: string;
  type: string;
  username: string;
  active: boolean;
}

export type AsbPhase = 'checking' | 'login' | 'ready';

export interface AsbSettingsCardProps {
  draft: AsbSettings;
  setField: AsbSetField;
}

export interface AsbWebhookInfoView {
  url?: string;
  pending_update_count?: number;
  last_error_message?: string;
}

export interface AsbWebhookView {
  ok?: boolean;
  reason?: string;
  message?: string;
  connected?: boolean;
  hasSecret?: boolean;
  expectedUrl?: string;
  info?: AsbWebhookInfoView;
}

export interface AsbSystemView extends AsbPublicSystemInfo {
  webhook?: AsbWebhookView | null;
  cron?: AsbCronHeartbeat | null;
  serverNow?: number;
}

export type AsbAdScheduleType = AsbAd['schedule']['type'];

export interface AsbAdDraft {
  id: string;
  name: string;
  text: string;
  photoUrl: string;
  buttonText: string;
  buttonUrl: string;
  pin: boolean;
  disableNotification: boolean;
  deleteAfterMinutes: number | string;
  enabled: boolean;
  schedType: AsbAdScheduleType;
  schedTime: string;
  schedDays: number[];
  schedInterval: number | string;
  schedRunAtLocal: string;
  timezone: string;
}

export interface AsbAdNotice {
  kind: 'ok' | 'error';
  text: string;
}

export interface AsbWebhookResult {
  ok?: boolean;
  skipped?: boolean;
  code?: string;
  params?: Record<string, unknown>;
  message?: string;
  webhookUrl?: string;
}

export interface AsbApiData {
  ok?: boolean;
  error?: string;
  code?: string;
  [key: string]: unknown;
}

export interface AsbApiResult<T = AsbApiData> {
  ok: boolean;
  status: number;
  data: T;
  network: boolean;
}

export interface AsbNavItem {
  id: string;
  icon?: string;
  labelKey: string;
  group?: string;
  globalOnly?: boolean;
  label?: string;
}
