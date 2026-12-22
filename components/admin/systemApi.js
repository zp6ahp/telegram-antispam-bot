async function request(url, options) {
  try {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.ok), status: res.status, data, network: false };
  } catch {
    return { ok: false, status: 0, data: {}, network: true };
  }
}

export function fetchSystem() {
  return request('/api/admin/system', { cache: 'no-store' });
}

export function putSystem(payload) {
  return request('/api/admin/system', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function applyWebhookRequest() {
  return request('/api/admin/system/webhook', { method: 'POST' });
}
