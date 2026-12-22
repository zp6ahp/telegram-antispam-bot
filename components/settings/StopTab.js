'use client';

import LinksCard from './LinksCard';
import StopWordsCard from './StopWordsCard';
import CapsCard from './CapsCard';
import EmojiCard from './EmojiCard';
import ForwardsCard from './ForwardsCard';
import FloodCard from './FloodCard';
import DuplicatesCard from './DuplicatesCard';

export default function StopTab({ draft, setField }) {
  return (
    <div className="stack">
      <div className="tab-note">
        🛑 <b>СТОП</b> — фильтры текста, ссылок и поведения в чате: ссылки, стоп-слова, КАПС,
        эмодзи, пересылки и сообщения от имени каналов, флуд и дубли.
      </div>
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
