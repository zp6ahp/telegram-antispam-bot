// @ts-check
/* Каталог кодов ошибок API: единый источник для перевода, тестов полноты и документации. */

/**
 * @typedef {{ ok: false, code: string, error: string }} ApiErrorBody
 */

/**
 * @typedef {'api.unauthorized' | 'api.forbidden' | 'api.globalOnly' | 'api.adsGlobalOnly' | 'api.accessUnknown' | 'api.chatAccessDenied' | 'api.chatNotFound' | 'api.invalidChatId' | 'api.invalidRequest' | 'api.chatIdRequired' | 'api.chatOrPostIdRequired' | 'api.expectedJson' | 'api.expectedSettingsJson' | 'api.postNotFound' | 'api.savePostFailed' | 'api.deletePostFailed' | 'api.sendPostFailed' | 'api.saveChatSettingsFailed' | 'api.deleteChatFailed' | 'api.deleteChatForbidden' | 'api.auth.passwordLoginNotConfiguredTelegram' | 'api.auth.passwordLoginNotConfiguredSetup' | 'api.auth.tooManyFails' | 'api.auth.wrongPassword' | 'api.auth.telegramInitDataRequired' | 'api.auth.tokenNotConfigured' | 'api.auth.telegramValidationFailed' | 'api.me.setupRequired' | 'api.setup.alreadyDone' | 'api.setup.tooMany' | 'api.setup.disabled' | 'api.setup.invalidCode' | 'api.setup.passwordShort' | 'api.setup.saveFailed' | 'api.setup.savedRereadFailed' | 'api.setup.tokenMissing' | 'api.setup.secretInvalid' | 'api.setup.secretWrong' | 'api.system.readFailed' | 'api.system.saveFailed' | 'api.system.saveError' | 'api.system.secretsUnreadable' | 'api.system.invalidAppUrl' | 'api.system.passwordShort' | 'api.system.webhookSecretInvalid' | 'api.system.setupSecretInvalid' | 'api.system.casKeyInvalid' | 'api.system.tokenFormatInvalid' | 'api.admin.invalidIds' | 'api.admin.tooManyIds' | 'api.admin.invalidId' | 'api.admin.invalidIdShort' | 'api.webhook.tokenFormatExpected' | 'api.webhook.tokenRejected' | 'api.webhook.unreachable' | 'api.webhook.readSettingsFailed' | 'api.webhook.tokenNotSet' | 'api.webhook.apiError' | 'api.webhook.statusFetchFailed' | 'api.webhook.tokenMissing' | 'api.webhook.appUrlMissing' | 'api.webhook.appUrlHttps' | 'api.webhook.secretMissing' | 'api.ads.textRequired' | 'api.ads.textTooLong' | 'api.ads.photoInvalid' | 'api.ads.captionTooLong' | 'api.ads.buttonUrlRequired' | 'api.ads.buttonTextRequired' | 'api.ads.buttonTextTooLong' | 'api.ads.buttonUrlInvalid' | 'api.ads.dateRequired' | 'api.ads.dayRequired' | 'api.ads.intervalInvalid' | 'api.ads.validationFailed' | 'api.ads.busy' | 'api.ads.manualPending' | 'api.cron.readFailed' | 'api.cron.runFailed'} ApiErrorCode
 */

export const API_ERROR_CODES = Object.freeze([
  'api.unauthorized',
  'api.forbidden',
  'api.globalOnly',
  'api.adsGlobalOnly',
  'api.accessUnknown',
  'api.chatAccessDenied',
  'api.chatNotFound',
  'api.invalidChatId',
  'api.invalidRequest',
  'api.chatIdRequired',
  'api.chatOrPostIdRequired',
  'api.expectedJson',
  'api.expectedSettingsJson',
  'api.postNotFound',
  'api.savePostFailed',
  'api.deletePostFailed',
  'api.sendPostFailed',
  'api.saveChatSettingsFailed',
  'api.deleteChatFailed',
  'api.deleteChatForbidden',
  'api.auth.passwordLoginNotConfiguredTelegram',
  'api.auth.passwordLoginNotConfiguredSetup',
  'api.auth.tooManyFails',
  'api.auth.wrongPassword',
  'api.auth.telegramInitDataRequired',
  'api.auth.tokenNotConfigured',
  'api.auth.telegramValidationFailed',
  'api.me.setupRequired',
  'api.setup.alreadyDone',
  'api.setup.tooMany',
  'api.setup.disabled',
  'api.setup.invalidCode',
  'api.setup.passwordShort',
  'api.setup.saveFailed',
  'api.setup.savedRereadFailed',
  'api.setup.tokenMissing',
  'api.setup.secretInvalid',
  'api.setup.secretWrong',
  'api.system.readFailed',
  'api.system.saveFailed',
  'api.system.saveError',
  'api.system.secretsUnreadable',
  'api.system.invalidAppUrl',
  'api.system.passwordShort',
  'api.system.webhookSecretInvalid',
  'api.system.setupSecretInvalid',
  'api.system.casKeyInvalid',
  'api.system.tokenFormatInvalid',
  'api.admin.invalidIds',
  'api.admin.tooManyIds',
  'api.admin.invalidId',
  'api.admin.invalidIdShort',
  'api.webhook.tokenFormatExpected',
  'api.webhook.tokenRejected',
  'api.webhook.unreachable',
  'api.webhook.readSettingsFailed',
  'api.webhook.tokenNotSet',
  'api.webhook.apiError',
  'api.webhook.statusFetchFailed',
  'api.webhook.tokenMissing',
  'api.webhook.appUrlMissing',
  'api.webhook.appUrlHttps',
  'api.webhook.secretMissing',
  'api.ads.textRequired',
  'api.ads.textTooLong',
  'api.ads.photoInvalid',
  'api.ads.captionTooLong',
  'api.ads.buttonUrlRequired',
  'api.ads.buttonTextRequired',
  'api.ads.buttonTextTooLong',
  'api.ads.buttonUrlInvalid',
  'api.ads.dateRequired',
  'api.ads.dayRequired',
  'api.ads.intervalInvalid',
  'api.ads.validationFailed',
  'api.ads.busy',
  'api.ads.manualPending',
  'api.cron.readFailed',
  'api.cron.runFailed',
]);

export const API_ERROR_CODE_SET = new Set(API_ERROR_CODES);

/** @param {string} code @returns {boolean} */
export function isApiErrorCode(code) {
  return API_ERROR_CODE_SET.has(code);
}
