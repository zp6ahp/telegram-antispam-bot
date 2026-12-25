import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'contract-helpers-fixed-secret';
const { AppError, errorCode, localizeError } = await import('../lib/errors.js');
const { t } = await import('../lib/i18n/index.js');
const {
  makeSession, serializeSessionCookie, clearSessionCookie,
  readSessionPayload, parseCookies, hmac, COOKIE_NAME,
} = await import('../lib/auth/session-token.js');
const { encryptSecrets, decryptSecrets, safeEqualStr } = await import('../lib/config/crypto.js');
const { hashPassword, verifyPasswordHash } = await import('../lib/config/password.js');

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('errors helpers: AppError, errorCode and localizeError branches', () => {
  const err = new AppError('api.forbidden', { reason: 'test' });
  check(
    'AppError: name/code/params/message',
    err instanceof Error && err.name === 'AppError' && err.code === 'api.forbidden' &&
      err.params.reason === 'test' && err.message === 'api.forbidden'
  );
  const noParams = errorCode('api.unauthorized');
  const withParams = errorCode('api.admin.invalidId', { item: 'x' });
  check(
    'errorCode: params included only when non-empty',
    noParams.ok === false && noParams.code === 'api.unauthorized' && !('params' in noParams) &&
      withParams.params?.item === 'x'
  );

  check(
    'localizeError: known AppError code',
    localizeError('en', err) === t('en', 'api.forbidden')
  );
  check(
    'localizeError: unknown code uses message or String(code)',
    localizeError('en', { code: 'api.unknown', message: 'raw message' }) === 'raw message' &&
      localizeError('en', { code: 'api.unknown' }) === 'api.unknown'
  );
  check(
    'localizeError: string codes and raw strings',
    localizeError('en', 'api.unauthorized') === t('en', 'api.unauthorized') &&
      localizeError('en', 'raw string') === 'raw string'
  );
  check(
    'localizeError: fallback and empty values',
    localizeError('en', null) === t('en', 'api.invalidRequest') &&
      localizeError('en', undefined, 'api.forbidden') === t('en', 'api.forbidden') &&
      localizeError('en', 42) === '42' &&
      localizeError('en', '') === t('en', 'api.invalidRequest')
  );
});

test('session-token helpers: cookie flags, malformed/expired/revoked payloads, parseCookies', () => {
  const session = makeSession({ uid: 7, name: 'Tester', via: 'password', authVersion: 2 });
  const serialized = serializeSessionCookie(session);
  const token = serialized.split(';')[0];
  const cookieValue = token.slice(`${COOKIE_NAME}=`.length);
  check(
    'session cookie: valid payload round-trip without Secure in non-production',
    !serialized.includes('; Secure') && readSessionPayload(cookieValue)?.uid === 7 &&
      readSessionPayload(cookieValue)?.av === 2
  );

  const prevEnv = process.env.NODE_ENV;
  const prevInsecure = process.env.ASB_INSECURE_COOKIES;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.ASB_INSECURE_COOKIES;
    check(
      'session cookie: production adds Secure to set and clear cookies',
      serializeSessionCookie(session).includes('; Secure') && clearSessionCookie().includes('; Secure')
    );
    process.env.ASB_INSECURE_COOKIES = '1';
    check(
      'session cookie: ASB_INSECURE_COOKIES=1 removes Secure for local E2E',
      !serializeSessionCookie(session).includes('; Secure') && !clearSessionCookie().includes('; Secure')
    );
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevInsecure === undefined) delete process.env.ASB_INSECURE_COOKIES;
    else process.env.ASB_INSECURE_COOKIES = prevInsecure;
  }

  // readSessionPayload: пустой/битый токен, неверная подпись, не-JSON, не объект, без exp/sid, истёкший.
  const signedBody = (value) => {
    const body = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${body}.${hmac(body)}`;
  };
  const rawBody = (text) => {
    const body = Buffer.from(text).toString('base64url');
    return `${body}.${hmac(body)}`;
  };
  check(
    'session payload: malformed and bad signature rejected',
    readSessionPayload('') === null &&
      readSessionPayload('no-dot') === null &&
      readSessionPayload('a.b.c') === null &&
      readSessionPayload(`${cookieValue.slice(0, -1)}x`) === null
  );
  check(
    'session payload: non-JSON, non-object and missing fields rejected',
    readSessionPayload(rawBody('not-json')) === null &&
      readSessionPayload(signedBody('string')) === null &&
      readSessionPayload(signedBody({ uid: 1, exp: Date.now() + 1000 })) === null &&
      readSessionPayload(signedBody({ uid: 1, sid: 's' })) === null
  );
  check(
    'session payload: expired token rejected',
    readSessionPayload(signedBody({ uid: 1, sid: 's', exp: Date.now() - 1000 })) === null
  );
  check(
    'parseCookies: empty/encoded/malformed pairs',
    JSON.stringify(parseCookies('a=1; =x; b=%E0%A4%A; c=%20ok')) ===
      JSON.stringify({ a: '1', b: '%E0%A4%A', c: ' ok' }) &&
      JSON.stringify(parseCookies(null)) === '{}'
  );
});

test('crypto/password helpers: malformed blobs, safeEqualStr and invalid hashes', () => {
  const enc = encryptSecrets({ a: 'b' });
  check('crypto: encrypt/decrypt roundtrip and null object', decryptSecrets(enc)?.a === 'b' && decryptSecrets(encryptSecrets(null)).a === undefined);
  check(
    'crypto: malformed secrets blob variants return null',
    decryptSecrets(null) === null &&
      decryptSecrets({ ...enc, v: 2 }) === null &&
      decryptSecrets({ ...enc, iv: '' }) === null &&
      decryptSecrets({ ...enc, tag: '' }) === null &&
      decryptSecrets({ ...enc, data: '' }) === null &&
      decryptSecrets({ ...enc, tag: 'bad-tag' }) === null
  );
  check('safeEqualStr: equal and different values', safeEqualStr('abc', 'abc') === true && safeEqualStr('abc', 'abcd') === false && safeEqualStr(null, '') === true);

  const hash = hashPassword('password123');
  check('password: hash/verify roundtrip', verifyPasswordHash('password123', hash) === true && verifyPasswordHash('wrong', hash) === false);
  check(
    'password: malformed stored hashes rejected',
    verifyPasswordHash('x', '') === false &&
      verifyPasswordHash('x', 'bcrypt$1$2$3$4$5') === false &&
      verifyPasswordHash('x', 'scrypt$bad$8$1$c2FsdA$aGFzaA') === false &&
      verifyPasswordHash('x', 'scrypt$16384$8$1$$') === false &&
      verifyPasswordHash('x', 'scrypt$100$8$1$c2FsdA$aGFzaA') === false &&
      verifyPasswordHash('x', 'scrypt$16384$8$1$c2FsdA$') === false &&
      verifyPasswordHash('x', 'not-a-hash') === false
  );
});

test('contract helpers: no failed assertions', () => {
  console.log(fails ? `\n${fails} FAILED` : '\nALL CONTRACT HELPER TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
