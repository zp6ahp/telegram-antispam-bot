'use client';
import type { AsbSettings } from '@/types/domain.ts';
import type { AsbChatData, AsbSetField } from '@/types/ui.ts';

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
