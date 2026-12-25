// Глобальные кэши, переживающие перезагрузку модулей (serverless / dev HMR).
import type { Api } from 'grammy';
import type { Bot } from 'grammy';

export interface AsbTelegramWebApp {
  ready?: () => void;
  expand?: () => void;
  initData?: string;
}

export interface AsbMemoryGlobal {
  kv: Map<string, { value: string; exp: number }>;
  sets: Map<string, Set<string>>;
}

export interface AsbRateLimitEntry {
  count: number;
  exp: number;
}

export interface AsbCaptchaCleanupMetricsGlobal {
  published: number;
  consumed: number;
  [key: string]: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __asbRateLimit: Map<string, AsbRateLimitEntry> | undefined;
  // eslint-disable-next-line no-var
  var __asbCaptchaCleanupMetrics: AsbCaptchaCleanupMetricsGlobal | undefined;
  // eslint-disable-next-line no-var
  var __asbCaptchaCleanupCache: Map<string, number> | undefined;
  // eslint-disable-next-line no-var
  var __asbMemory: AsbMemoryGlobal | undefined;
  // eslint-disable-next-line no-var
  var __asbEphemeralKeyMaterial: string | undefined;
  // eslint-disable-next-line no-var
  var __asbApi: Api | undefined;
  // eslint-disable-next-line no-var
  var __asbApiToken: string | undefined;
  // eslint-disable-next-line no-var
  var __asbBot: Bot | undefined;
  // eslint-disable-next-line no-var
  var __asbBotToken: string | null | undefined;
  // eslint-disable-next-line no-var
  var __asbBotInit: Promise<Bot> | undefined;

  interface Window {
    Telegram?: { WebApp?: AsbTelegramWebApp };
  }
}

export {};
