#!/usr/bin/env node
/**
 * Проверяет, что Redis (Upstash REST) поддерживает Lua EVAL и атомарные CAS-операции.
 * Использование: npm run check:redis-cas
 * Коды выхода: 0 — всё поддерживается, 1 — ошибка/нет поддержки.
 */
import { loadLocalEnv } from './load-env.mjs';
import { checkRedisCasSupport } from '../lib/store/cas-check.js';

loadLocalEnv();

const result = await checkRedisCasSupport();
if (result.ok) {
  console.log('✅ Redis поддерживает Lua EVAL; атомарные CAS-операции работают.');
  console.log('   compare-and-del и compare-and-expire проверены на временном ключе.');
} else {
  console.error(`❌ Проверка Redis CAS не пройдена: ${result.error || 'неизвестная ошибка'}`);
  if (result.supported === false && result.configured) {
    console.error('   Lua EVAL не поддерживается — атомарные блокировки/CAS недоступны.');
    if (result.hint) console.error(`   ${result.hint}`);
  } else if (!result.configured) {
    console.error('   Задайте UPSTASH_REDIS_REST_URL/TOKEN или KV_REST_API_URL/TOKEN.');
  }
  process.exitCode = 1;
}
