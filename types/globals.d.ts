// Глобальные кэши, переживающие перезагрузку модулей (serverless / dev HMR).
declare var __asbRateLimit: Map<string, any> | undefined;
declare var __asbCaptchaCleanupMetrics: { published: number; consumed: number } | undefined;
declare var __asbCaptchaCleanupCache: Map<string, any> | undefined;
declare var __asbMemory: any;
declare var __asbEphemeralKeyMaterial: string | undefined;
declare var __asbApi: any;
declare var __asbApiToken: string | undefined;
declare var __asbBot: any;
declare var __asbBotToken: string | null | undefined;
declare var __asbBotInit: any;

interface Window {
  Telegram?: any;
}
