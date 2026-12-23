# Comprobación de Redis CAS (Lua EVAL)

[English](redis-cas-check.md) | [Русский](redis-cas-check.ru.md) | **Español**

El script `npm run check:redis-cas` verifica que el Redis configurado (Upstash REST)
admite Lua `EVAL` y las operaciones atómicas `kvCompareAndDel` / `kvCompareAndExpire`.
Sin soporte de Lua, las operaciones CAS están deshabilitadas por defecto (`REDIS_LUA_UNSUPPORTED`);
el fallback temporal no atómico solo se habilita con `ALLOW_REDIS_CAS_FALLBACK=1`.

## Cómo ejecutarlo

```bash
# local / staging / prod — con credenciales reales en el entorno o en .env.local
UPSTASH_REDIS_REST_URL=https://... UPSTASH_REDIS_REST_TOKEN=... npm run check:redis-cas

# o mediante .env.local
npm run check:redis-cas
```

Códigos de salida: `0` — EVAL y CAS funcionan; `1` — Redis no está configurado, EVAL no es
compatible o la comprobación CAS falló. Si Lua no está disponible, el script imprime una
pista sobre `ALLOW_REDIS_CAS_FALLBACK=1`.

## Comprobación automática en CI

- En `.github/workflows/ci.yml` hay un paso **Redis CAS check (if secrets configured)**.
- En `.github/workflows/redis-cas.yml` hay un workflow independiente (programación los lunes
  y `workflow_dispatch`).
- Los pasos usan los secrets de GitHub Actions `UPSTASH_REDIS_REST_URL` y
  `UPSTASH_REDIS_REST_TOKEN`. Si los secrets no están configurados, el paso no falla: muestra
  una advertencia y escribe `Redis CAS check skipped` en el resumen.

## Estado

| Comprobación | Fecha | Resultado |
| --- | --- | --- |
| Pruebas mock de EVAL/CAS (`tests/units.test.mjs`, `tests/redis-integration.test.mjs`) | — | ✅ pasan en CI |
| Upstash real, ejecución local con credenciales reales de `.env.local` | 2026-12-23 | ✅ `EVAL` es compatible; `kvCompareAndDel` y `kvCompareAndExpire` verificados en una clave temporal |

La comprobación se ejecutó con `npm run check:redis-cas` sin usar secrets de GitHub:
ambas transiciones CAS (`compare-and-del`, `compare-and-expire`) devolvieron el resultado
esperado y la clave temporal `asb:cas-check:*` fue eliminada. No es necesario
`ALLOW_REDIS_CAS_FALLBACK=1`.

Para repetir la comprobación en staging/prod, ejecute `npm run check:redis-cas` con
`UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` reales en el entorno o en `.env.local`;
el paso de CI y el workflow `Redis CAS check` siguen disponibles si desea configurar
ejecuciones automáticas mediante secrets de GitHub.

> Al cambiar el proveedor de Redis o la cuenta de Upstash, o tras rotar el token, repita
> `npm run check:redis-cas` en staging/prod y actualice la fecha/resultado en la tabla
> anterior. El workflow semanal `Redis CAS check` también está disponible para ejecuciones
> automáticas.
