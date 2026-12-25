export const NO_STORE = { 'Cache-Control': 'no-store' };

/** Безопасно читает JSON-тело запроса; при ошибке разбора возвращает null. */
export async function readJsonBody(/** @type {any} */ req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
