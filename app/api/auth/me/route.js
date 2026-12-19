import { NextResponse } from 'next/server';
import { getSession, getAccessibleChats, publicUser } from '@/lib/auth';
import { getConfig, isSetupRequired } from '@/lib/runtime-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req) {
  const session = await getSession(req);
  if (!session) {
    const config = await getConfig();
    const setupRequired = isSetupRequired(config);
    return NextResponse.json(
      {
        ok: false,
        error: setupRequired ? 'Требуется первичная настройка панели.' : 'Не авторизован.',
        setupRequired,
        // Код настройки требуется, только если задан SETUP_SECRET/CRON_SECRET в окружении
        setupCodeRequired: Boolean(config.sources.setupSecret === 'env'),
        passwordConfigured: Boolean(config.adminPasswordSet || config.envAdminPasswordSet),
      },
      { status: 401, headers: NO_STORE }
    );
  }
  const chats = await getAccessibleChats(session);
  return NextResponse.json(
    {
      ok: true,
      user: publicUser(session),
      canManageSystem: Boolean(session.global),
      chats: chats.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        username: c.username || '',
        active: c.active !== false,
      })),
    },
    { headers: NO_STORE }
  );
}
