export const NO_STORE = { 'Cache-Control': 'no-store' };

export interface JsonBodyRequest {
  json(): Promise<unknown>;
}

/** Безопасно читает JSON-тело запроса; при ошибке разбора возвращает null. */
export async function readJsonBody(req: JsonBodyRequest): Promise<any> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
