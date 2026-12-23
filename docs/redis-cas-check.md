# Redis CAS Check (Lua EVAL)

**English** | [Русский](redis-cas-check.ru.md) | [Español](redis-cas-check.es.md)

The `npm run check:redis-cas` script verifies that the configured Redis (Upstash REST)
supports Lua `EVAL` and the atomic `kvCompareAndDel` / `kvCompareAndExpire` operations.
Without Lua support, CAS operations are disabled by default (`REDIS_LUA_UNSUPPORTED`);
the temporary non-atomic fallback is enabled only with `ALLOW_REDIS_CAS_FALLBACK=1`.

## How to run

```bash
# local / staging / prod — with real credentials in the environment or .env.local
UPSTASH_REDIS_REST_URL=https://... UPSTASH_REDIS_REST_TOKEN=... npm run check:redis-cas

# or via .env.local
npm run check:redis-cas
```

Exit codes: `0` — EVAL and CAS work; `1` — Redis is not configured, EVAL is not supported,
or the CAS check failed. When Lua is unavailable, the script prints a hint about
`ALLOW_REDIS_CAS_FALLBACK=1`.

## Automated CI check

- `.github/workflows/ci.yml` includes the **Redis CAS check (if secrets configured)** step.
- `.github/workflows/redis-cas.yml` is a dedicated workflow (Monday schedule and
  `workflow_dispatch`).
- The steps use GitHub Actions secrets `UPSTASH_REDIS_REST_URL` and
  `UPSTASH_REDIS_REST_TOKEN`. If the secrets are not configured, the step does not fail; it
  prints a warning and writes `Redis CAS check skipped` to the summary.

## Status

| Check | Date | Result |
| --- | --- | --- |
| EVAL/CAS mock tests (`tests/units.test.mjs`, `tests/redis-integration.test.mjs`) | — | ✅ pass in CI |
| Real Upstash, local run with real credentials from `.env.local` | 2026-12-23 | ✅ `EVAL` is supported; `kvCompareAndDel` and `kvCompareAndExpire` verified on a temporary key |

The check was run with `npm run check:redis-cas` without GitHub secrets:
both CAS transitions (`compare-and-del`, `compare-and-expire`) returned the expected result,
and the temporary `asb:cas-check:*` key was removed. `ALLOW_REDIS_CAS_FALLBACK=1` is not required.

To re-run the check on staging/prod, run `npm run check:redis-cas` with real
`UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` in the environment or `.env.local`;
the CI step and the `Redis CAS check` workflow remain available if you want to enable
automated runs via GitHub secrets.

> After changing the Redis provider/Upstash account or rotating the token, re-run
> `npm run check:redis-cas` on staging/prod and update the date/result in the table above.
> The weekly `Redis CAS check` workflow is also available for automated runs.
