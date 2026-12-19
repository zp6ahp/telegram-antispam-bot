import { notFound } from 'next/navigation';
import { getChatInfo } from '@/lib/chatdata';
import { getSettings } from '@/lib/settings-store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { chatId } = await params;
  const info = await getChatInfo(String(chatId)).catch(() => null);
  return {
    title: info ? `Правила чата «${info.title}»` : 'Правила чата',
  };
}

export default async function RulesPage({ params }) {
  const { chatId } = await params;
  const id = String(chatId);
  if (!/^-?\d+$/.test(id)) notFound();
  const info = await getChatInfo(id);
  if (!info) notFound();
  const settings = await getSettings(id);
  const rules = (settings.rules?.text || '').trim() || 'Правила чата пока не заданы.';

  return (
    <main className="rules-page">
      <div className="rules-card">
        <div className="rules-badge">📜 Правила чата</div>
        <h1 className="rules-title">{info.title}</h1>
        <div className="rules-text">{rules}</div>
        <div className="rules-foot">
          Страница обновляется автоматически при изменении правил в панели управления.
        </div>
      </div>
    </main>
  );
}
