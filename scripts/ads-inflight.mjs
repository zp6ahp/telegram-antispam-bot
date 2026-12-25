#!/usr/bin/env node
/**
 * Диагностика и сброс зависших маркеров рекламы (inFlight/manualInFlight).
 * Использование:
 *   npm run ads:inflight
 *   npm run ads:inflight -- <chatId>
 *   npm run ads:inflight -- --clear <chatId> <adId>
 */
import { loadLocalEnv } from './load-env.mjs';
import { listInflightAds, clearAdInflight } from '../lib/ads/inflight-admin.ts';

loadLocalEnv();

const args = process.argv.slice(2);
if (args[0] === '--clear') {
  const chatId = args[1];
  const adId = args[2];
  if (!chatId || !adId) {
    console.error('❌ Использование: npm run ads:inflight -- --clear <chatId> <adId>');
    process.exitCode = 1;
  } else {
    const res = await clearAdInflight(chatId, adId);
    if (res.ok) console.log(`✅ Маркеры поста ${adId} в чате ${chatId} сброшены (были: ${res.cleared ? 'да' : 'нет'}).`);
    else {
      console.error(`❌ ${res.code === 'api.postNotFound' ? 'Пост не найден.' : res.error || 'Не удалось сбросить маркеры.'}`);
      process.exitCode = 1;
    }
  }
} else {
  const chatId = args[0] || null;
  const items = await listInflightAds({ chatId });
  if (!items.length) {
    console.log('✅ Зависших маркеров inFlight/manualInFlight не найдено.');
  } else {
    console.log(`Найдено маркеров: ${items.length}`);
    for (const it of items) {
      console.log(
        `- chat=${it.chatId} ad=${it.adId} (${it.kind}) «${it.name}» startedAt=${it.startedAt || '—'} result=${it.hasResult ? (it.resultOk ? 'ok' : 'error') : 'нет'} messageId=${it.messageId ?? '—'}`
      );
    }
    console.log('Сброс: npm run ads:inflight -- --clear <chatId> <adId>');
  }
}
