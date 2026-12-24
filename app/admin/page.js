import AdminApp from '@/components/AdminApp';
import { getServerLocale } from '@/lib/i18n/server.js';
import { t } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const locale = await getServerLocale();
  return { title: t(locale, 'admin.page.title') };
}

export default function AdminPage() {
  return <AdminApp />;
}
