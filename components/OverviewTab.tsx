'use client';

import StatsGrid from './overview/StatsGrid';
import OverviewToggles from './overview/OverviewToggles';

export default function OverviewTab({
  chatData,
  draft,
  setField,
  onTab,
}: {
  chatData: AsbChatData;
  draft: AsbSettings;
  setField: AsbSetField;
  onTab: (tab: string) => void;
}) {
  return (
    <div className="stack">
      <StatsGrid chatData={chatData} onTab={onTab} />
      <OverviewToggles draft={draft} setField={setField} />
    </div>
  );
}
