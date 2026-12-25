// UI-типы React-компонентов панели (глобальные, как и доменные Asb*-типы).

type AsbToastKind = 'ok' | 'error';

interface AsbToastData {
  message: string;
  kind?: string;
  id: number;
}

type AsbShowToast = (message: string, kind?: string) => void;

type AsbFieldValue = string | number | boolean | string[] | null | undefined;
type AsbSetField = (path: string, value: AsbFieldValue) => void;
type AsbSetSysField = (key: string, value: string) => void;
type AsbSetDraftField = (key: string, value: string | number | boolean | number[]) => void;

interface AsbSysDraft {
  botToken: string;
  webhookSecret: string;
  setupSecret: string;
  casApiKey: string;
  newPassword: string;
  newPasswordConfirm: string;
  adminIds: string;
  appUrl: string;
}

interface AsbChatData {
  info: AsbChatInfo;
  settings: AsbSettings;
  stats?: AsbChatStats;
  logs?: AsbLogEntry[];
}

interface AsbChatSummary {
  id: number;
  title: string;
  type: string;
  username: string;
  active: boolean;
}

type AsbPhase = 'checking' | 'login' | 'ready';

interface AsbSettingsCardProps {
  draft: AsbSettings;
  setField: AsbSetField;
}

interface AsbWebhookInfoView {
  url?: string;
  pending_update_count?: number;
  last_error_message?: string;
}

interface AsbWebhookView {
  ok?: boolean;
  reason?: string;
  message?: string;
  connected?: boolean;
  hasSecret?: boolean;
  expectedUrl?: string;
  info?: AsbWebhookInfoView;
}

interface AsbSystemView extends AsbPublicSystemInfo {
  webhook?: AsbWebhookView | null;
  cron?: AsbCronHeartbeat | null;
  serverNow?: number;
}

type AsbAdScheduleType = AsbAd['schedule']['type'];

interface AsbAdDraft {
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

interface AsbAdNotice {
  kind: 'ok' | 'error';
  text: string;
}

interface AsbApiResult<T = Record<string, any>> {
  ok: boolean;
  status: number;
  data: T;
  network: boolean;
}

interface AsbNavItem {
  id: string;
  icon?: string;
  labelKey: string;
  group?: string;
  globalOnly?: boolean;
  label?: string;
}
