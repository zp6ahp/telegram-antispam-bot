#!/usr/bin/env node
/**
 * Повторно запускает откат миграции чата с rollbackIncomplete по маркеру и снимку.
 * Использование: npm run recover-migration -- <oldChatId>
 */
import { loadLocalEnv } from './load-env.mjs';
import { recoverIncompleteMigration } from '../lib/chatdata.ts';

loadLocalEnv();

const oldId = process.argv[2];
if (!oldId || !/^-?\d+$/.test(String(oldId))) {
  console.error('❌ Укажите ID старого чата: npm run recover-migration -- <oldChatId>');
  process.exitCode = 1;
} else {
  const result = await recoverIncompleteMigration(oldId);
  if (result.ok) {
    console.log(`✅ Откат миграции чата ${oldId} завершён. Снимок удалён.`);
  } else {
    console.error(`❌ Не удалось восстановить чат ${oldId}: ${result.error || 'см. ошибки отката'}`);
    if (result.errors?.length) console.error('   Ошибки:', JSON.stringify(result.errors));
    process.exitCode = 1;
  }
}
