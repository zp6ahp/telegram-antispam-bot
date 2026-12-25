'use client';
import type { AsbSettingsCardProps } from '@/types/ui.ts';

import CaptchaCard from './CaptchaCard';
import SpamDbCard from './SpamDbCard';
import SandboxCard from './SandboxCard';

export default function NewbiesTab({ draft, setField }: AsbSettingsCardProps) {
  return (
    <div className="stack">
      <CaptchaCard draft={draft} setField={setField} />
      <SpamDbCard draft={draft} setField={setField} />
      <SandboxCard draft={draft} setField={setField} />
    </div>
  );
}
