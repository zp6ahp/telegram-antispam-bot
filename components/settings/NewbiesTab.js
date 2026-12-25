'use client';

import CaptchaCard from './CaptchaCard';
import SpamDbCard from './SpamDbCard';
import SandboxCard from './SandboxCard';

export default function NewbiesTab(/** @type {any} */ { draft, setField }) {
  return (
    <div className="stack">
      <CaptchaCard draft={draft} setField={setField} />
      <SpamDbCard draft={draft} setField={setField} />
      <SandboxCard draft={draft} setField={setField} />
    </div>
  );
}
