import { notFound } from 'next/navigation';
import { getChatInfo } from '@/lib/chatdata';
import { getSettings } from '@/lib/settings-store';
import { t } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

async function loadRulesPage(chatId: string | number) {
  const id = String(chatId);
  if (!/^-?\d+$/.test(id)) return null;
  const info = await getChatInfo(id).catch(() => null);
  if (!info) return null;
  const settings = await getSettings(id);
  const locale = settings.language || 'en';
  const rules = (settings.rules?.text || '').trim() || t(locale, 'content.rules.empty');
  return { info, locale, rules };
}

export async function generateMetadata({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = await params;
  const page = await loadRulesPage(chatId);
  const locale = page?.locale || 'en';
  return {
    title: page
      ? t(locale, 'rules.page.title', { title: page.info.title })
      : t(locale, 'rules.page.titleFallback'),
  };
}

export default async function RulesPage({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = await params;
  const page = await loadRulesPage(chatId);
  if (!page) notFound();
  const { info, locale, rules } = page;

  return (
    <main className="rules-page" lang={locale}>
      <div className="rules-card">
        <div className="rules-badge">{t(locale, 'rules.page.badge')}</div>
        <h1 className="rules-title">{info.title}</h1>
        <div className="rules-text">{rules}</div>
        <div className="rules-foot">{t(locale, 'rules.page.footer')}</div>
      </div>
    </main>
  );
}
