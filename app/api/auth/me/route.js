import { NextResponse } from 'next/server';
import { getSession, getAccessibleChats, publicUser } from '@/lib/auth';
import { getConfig, isSetupRequired } from '@/lib/runtime-config';
import { NO_STORE } from '@/lib/http';
import { isFirstRunCodeAvailable } from '@/lib/config';
import { resolveRequestLocale, t } from '@/lib/i18n';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const locale = resolveRequestLocale(req);
  const session = await getSession(req);
  if (!session) {
    const config = await getConfig();
    const setupRequired = isSetupRequired(config);
    return NextResponse.json(
      {
        ok: false,
        error: setupRequired ? t(locale, 'api.me.setupRequired') : t(locale, 'api.unauthorized'),
        setupRequired,
        // Мастер первого запуска всегда запрашивает код первого входа (по умолчанию 2468)
        setupCodeRequired: setupRequired,
        setupCodeConfigured: isFirstRunCodeAvailable(),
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
      accessWarning: chats.some((c) => c.accessUnknown),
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
