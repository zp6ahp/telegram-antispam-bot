/** Единый JSON-клиент для API панели: { ok, status, data, network }. */
export async function apiRequest(/** @type {any} */ url, /** @type {any} */ options) {
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), status: res.status, data, network: false };
  } catch {
    return { ok: false, status: 0, data: {}, network: true };
  }
}
