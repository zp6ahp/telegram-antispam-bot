'use client';

import StopTab from './settings/StopTab';
import NewbiesTab from './settings/NewbiesTab';
import RulesTab from './settings/RulesTab';
import WarningsTab from './settings/WarningsTab';

/** @type {Record<string, any>} */
const TAB_COMPONENTS = {
  text: StopTab,
  newbies: NewbiesTab,
  rules: RulesTab,
  warnings: WarningsTab,
};

export default function SettingsTabs(/** @type {any} */ { tab, draft, setField }) {
  const Component = TAB_COMPONENTS[tab];
  if (!Component) return null;
  return <Component draft={draft} setField={setField} />;
}
