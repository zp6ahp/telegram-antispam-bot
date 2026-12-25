import { apiError, apiErrorPayload } from '../lib/api-response.js';
import { AppError, errorCode, localizeError } from '../lib/errors.js';
import { API_ERROR_CODES, API_ERROR_CODE_SET, isApiErrorCode } from '../lib/error-codes.js';
import type { ApiErrorBody, ApiErrorCode } from '../lib/error-codes.js';

const payload: ApiErrorBody = apiErrorPayload('en', 'api.unauthorized');
const code: ApiErrorCode = payload.code as ApiErrorCode;
const okFalse: false = payload.ok;
const message: string = payload.error;

// @ts-expect-error ApiErrorBody.ok must stay literal false
const badOk: true = payload.ok;

// @ts-expect-error unknown codes must not be assignable to ApiErrorCode
const badCode: ApiErrorCode = 'api.notARealCode';

const catalogBody: ApiErrorBody = { ok: false, code: API_ERROR_CODES[0], error: message };
const err = new AppError('api.forbidden', { reason: 'typecheck' });
const errCode: string = err.code;
const errParams: Record<string, unknown> = err.params;
const result = errorCode('api.unauthorized', { reason: 'typecheck' });
const localized: string = localizeError('en', err);
const localizedUnknown: string = localizeError('ru', 'api.unauthorized');
const known: boolean = isApiErrorCode('api.forbidden');
const catalogSize: number = API_ERROR_CODES.length;
const setSize: number = API_ERROR_CODE_SET.size;
const res = apiError('en', 'api.expectedJson', undefined, 400);
const resStatus: number = res.status;

export const apiContractTypeChecks = {
  payload, code, okFalse, message, catalogBody, err, errCode, errParams,
  result, localized, localizedUnknown, known, catalogSize, setSize, res, resStatus,
  badOk, badCode,
};
