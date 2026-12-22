# Проверка Redis CAS (Lua EVAL)

Скрипт `npm run check:redis-cas` проверяет, что настроенный Redis (Upstash REST)
поддерживает Lua `EVAL` и атомарные операции `kvCompareAndDel` / `kvCompareAndExpire`.
Без поддержки Lua CAS-операции по умолчанию запрещены (`REDIS_LUA_UNSUPPORTED`);
временный неатомарный fallback включается только `ALLOW_REDIS_CAS_FALLBACK=1`.

## Как запустить

```bash
# локально / staging / prod — с реальными кредами в окружении или .env.local
UPSTASH_REDIS_REST_URL=https://... UPSTASH_REDIS_REST_TOKEN=... npm run check:redis-cas

# или через .env.local
npm run check:redis-cas
```

Коды выхода: `0` — EVAL и CAS работают; `1` — Redis не настроен, EVAL не поддерживается
или проверка CAS не прошла. При отсутствии Lua скрипт печатает подсказку про
`ALLOW_REDIS_CAS_FALLBACK=1`.

## Автоматическая проверка в CI

- В `.github/workflows/ci.yml` добавлен шаг **Redis CAS check (if secrets configured)**.
- В `.github/workflows/redis-cas.yml` — отдельный workflow (schedule по понедельникам и
  `workflow_dispatch`).
- Шаги используют GitHub Actions secrets `UPSTASH_REDIS_REST_URL` и
  `UPSTASH_REDIS_REST_TOKEN`. Если секреты не заданы, шаг не падает, а пишет
  предупреждение и `Redis CAS check skipped` в summary.

## Статус

| Проверка | Статус |
| --- | --- |
| Mock-тесты EVAL/CAS (`tests/units.test.mjs`, `tests/redis-integration.test.mjs`) | ✅ проходят в CI |
| Реальный Upstash (staging/prod) | ⏳ требуется запуск с реальными кредами; в среде разработки кредов нет |

После первого запуска с реальными кредами зафиксируйте дату, окружение и результат
в таблице выше (или приложите ссылку на успешный run workflow `Redis CAS check`).
