import { getConfig } from '@/lib/config';
import { handleUpdate } from '@/lib/bot';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  const { webhookSecret } = getConfig();
  if (webhookSecret) {
    const got = request.headers.get('x-telegram-bot-api-secret-token') || '';
    if (got !== webhookSecret) {
      return new Response('forbidden', { status: 403 });
    }
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return Response.json({ ok: true });
  }

  try {
    await handleUpdate(update);
  } catch (error) {
    console.error('[webhook] error:', error?.description || error?.message || error);
  }
  return Response.json({ ok: true });
}

export async function GET() {
  return Response.json({ ok: true, service: 'telegram-antispam-bot' });
}
