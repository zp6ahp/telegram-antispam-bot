# Проверка Redis CAS (Lua EVAL)

[English](redis-cas-check.md) | **Русский** | [Español](redis-cas-check.es.md)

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

| Проверка | Дата | Результат |
| --- | --- | --- |
| Mock-тесты EVAL/CAS (`tests/units.test.mjs`, `tests/redis-integration.test.mjs`) | — | ✅ проходят в CI |
| Реальный Upstash, локальный запуск с реальными кредами из `.env.local` | 2026-12-23 | ✅ `EVAL` поддерживается; `kvCompareAndDel` и `kvCompareAndExpire` проверены на временном ключе |

Проверка выполнена командой `npm run check:redis-cas` без использования GitHub secrets:
оба CAS-перехода (`compare-and-del`, `compare-and-expire`) вернули ожидаемый результат,
временный ключ `asb:cas-check:*` удалён. `ALLOW_REDIS_CAS_FALLBACK=1` не требуется.

Для повторной проверки на staging/prod достаточно запустить `npm run check:redis-cas`
с реальными `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` в окружении или `.env.local`;
CI-шаг и workflow `Redis CAS check` остаются доступны при желании настроить автоматический
прогон через GitHub secrets.

> При смене Redis-провайдера/аккаунта Upstash или после ротации токена повторите `npm run check:redis-cas` на staging/prod и обновите дату/результат в таблице выше. Еженедельный workflow `Redis CAS check` также доступен для автоматического прогона.
