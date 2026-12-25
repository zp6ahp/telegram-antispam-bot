'use client';

import StatsGrid from './overview/StatsGrid';
import OverviewToggles from './overview/OverviewToggles';

export default function OverviewTab(/** @type {any} */ { chatData, draft, setField, onTab }) {
  return (
    <div className="stack">
      <StatsGrid chatData={chatData} onTab={onTab} />
      <OverviewToggles draft={draft} setField={setField} />
    </div>
  );
}
