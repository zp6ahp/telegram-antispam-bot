'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import LinksCard from './LinksCard';
import StopWordsCard from './StopWordsCard';
import CapsCard from './CapsCard';
import EmojiCard from './EmojiCard';
import ForwardsCard from './ForwardsCard';
import FloodCard from './FloodCard';
import DuplicatesCard from './DuplicatesCard';
import { useI18n } from '../i18n/I18nProvider';

export default function StopTab({ draft, setField }: AsbSettingsCardProps) {
  const { t } = useI18n();
  return (
    <div className="stack">
      <div className="tab-note">{t('settings.stop.note')}</div>
      <LinksCard draft={draft} setField={setField} />
      <StopWordsCard draft={draft} setField={setField} />
      <CapsCard draft={draft} setField={setField} />
      <EmojiCard draft={draft} setField={setField} />
      <ForwardsCard draft={draft} setField={setField} />
      <FloodCard draft={draft} setField={setField} />
      <DuplicatesCard draft={draft} setField={setField} />
    </div>
  );
}
