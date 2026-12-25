'use client';

import StopTab from './settings/StopTab';
import NewbiesTab from './settings/NewbiesTab';
import RulesTab from './settings/RulesTab';
import WarningsTab from './settings/WarningsTab';
const TAB_COMPONENTS: Record<string, (props: AsbSettingsCardProps) => any> = {
  text: StopTab,
  newbies: NewbiesTab,
  rules: RulesTab,
  warnings: WarningsTab,
};

export default function SettingsTabs({ tab, draft, setField }: { tab: string } & AsbSettingsCardProps) {
  const Component = TAB_COMPONENTS[tab];
  if (!Component) return null;
  return <Component draft={draft} setField={setField} />;
}
