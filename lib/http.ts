export const NO_STORE = { 'Cache-Control': 'no-store' };

export interface JsonBodyRequest {
  json(): Promise<unknown>;
}

/** Безопасно читает JSON-тело запроса; при ошибке разбора возвращает null. */
export async function readJsonBody<T = Record<string, unknown>>(req: JsonBodyRequest): Promise<T | null> {
  try {
    const data = await req.json();
    return data && typeof data === 'object' ? (data as T) : null;
  } catch {
    return null;
  }
}
