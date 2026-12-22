import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lib = (name) => pathToFileURL(path.resolve(ROOT_DIR, 'lib', name)).href;

process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

const store = await import(lib('store.js'));

// Минимальный in-memory Redis REST-мок для интеграционного теста.
const data = new Map();
let now = Date.now();
const live = (key) => {
  const e = data.get(key);
  if (!e) return null;
  if (e.exp && e.exp <= now) {
    data.delete(key);
    return null;
  }
  return e;
};
const set = (key, value, ttl) => {
  data.set(key, { value: String(value), exp: ttl ? now + ttl * 1000 : 0 });
};
const del = (key) => {
  const had = live(key) !== null;
  data.delete(key);
  return had ? 1 : 0;
};
const expire = (key, ttl) => {
  const e = live(key);
  if (!e) return 0;
  e.exp = now + ttl * 1000;
  return 1;
};
const runCommand = (cmd) => {
  const op = String(cmd[0]).toUpperCase();
  if (op === 'GET') return live(cmd[1])?.value ?? null;
  if (op === 'SET') {
    const key = cmd[1];
    const value = cmd[2];
    const nx = cmd.includes('NX');
    const exIdx = cmd.indexOf('EX');
    const ttl = exIdx >= 0 ? Number(cmd[exIdx + 1]) : 0;
    if (nx && live(key)) return null;
    set(key, value, ttl);
    return 'OK';
  }
  if (op === 'DEL') return cmd.slice(1).reduce((n, key) => n + del(key), 0);
  if (op === 'EXPIRE') return expire(cmd[1], Number(cmd[2]));
  if (op === 'INCR') {
    const e = live(cmd[1]);
    const next = (e ? Number(e.value) || 0 : 0) + 1;
    data.set(cmd[1], { value: String(next), exp: e?.exp || 0 });
    return next;
  }
  if (op === 'EVAL') {
    const script = String(cmd[1]);
    const key = cmd[3];
    const expected = cmd[4];
    if (live(key)?.value !== expected) return 0;
    if (script.includes("redis.call('DEL'")) return del(key);
    if (script.includes("redis.call('EXPIRE'")) return expire(key, Number(cmd[5]));
    return 0;
  }
  throw new Error(`unsupported redis command ${op}`);
};

globalThis.fetch = async (url, init) => {
  const commands = JSON.parse(init.body);
  const results = commands.map((cmd) => {
    try {
      return { result: runCommand(cmd) };
    } catch (error) {
      return { error: error.message };
    }
  });
  return { ok: true, status: 200, json: async () => results };
};

let fails = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond ? '' : ' | ' + extra}`);
  if (!cond) fails++;
};

test('redis REST integration (mock)', async () => {
  // Базовые JSON-операции идём через Redis-путь, а не memory.
  await store.setJSON('it:key', { a: 1 }, 60);
  const got = await store.getJSON('it:key', null);
  check('redis path: setJSON/getJSON', got?.a === 1, JSON.stringify(got));

  // Атомарный CAS через EVAL.
  await store.kvSet('it:lock', 'token-1', 30);
  check('redis path: wrong token does not delete', (await store.kvCompareAndDel('it:lock', 'wrong')) === 0);
  check('redis path: right token deletes', (await store.kvCompareAndDel('it:lock', 'token-1')) === 1);
  await store.kvSet('it:lock', 'token-2', 30);
  check('redis path: wrong token does not extend', (await store.kvCompareAndExpire('it:lock', 'wrong', 100)) === 0);
  check('redis path: right token extends', (await store.kvCompareAndExpire('it:lock', 'token-2', 100)) === 1);
  await store.kvDel('it:lock');

  // withLock на Redis-пути: конкурентный вызов получает LOCK_TIMEOUT, после освобождения — успех.
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  const first = store.withLock('it:held', async () => {
    await hold;
    return 'first';
  }, { waitMs: 100 });
  await new Promise((r) => setTimeout(r, 20));
  let timeoutErr = null;
  try {
    await store.withLock('it:held', async () => 'second', { waitMs: 30 });
  } catch (error) {
    timeoutErr = error;
  }
  check('redis path: withLock timeout rejects LOCK_TIMEOUT', timeoutErr?.code === 'LOCK_TIMEOUT', String(timeoutErr));
  release();
  check('redis path: first withLock completes', (await first) === 'first');
  const after = await store.withLock('it:held', async () => 'third', { waitMs: 100 });
  check('redis path: lock released after completion', after === 'third');
  check('redis path: lock key removed', (await store.kvGet('it:held')) === null);

  console.log(fails ? `\n${fails} FAILED` : '\nALL REDIS INTEGRATION TESTS PASSED');
  assert.equal(fails, 0, `${fails} checks failed`);
});
