'use client';

import { GROUPS, TABS } from './constants';

/** Вычисляет доступные разделы/подразделы и переключение групп. */
export default function useAdminNavigation({ tab, user }) {
  const visibleTabs = TABS.filter((t) => !t.globalOnly || user?.global);
  const visibleGroups = GROUPS.filter((g) => !g.globalOnly || user?.global);
  const activeTab = tab === 'overview' || visibleTabs.some((t) => t.id === tab) ? tab : 'overview';
  const activeGroup =
    activeTab === 'overview' ? null : visibleTabs.find((t) => t.id === activeTab)?.group || null;
  const groupTabs = activeGroup ? visibleTabs.filter((t) => t.group === activeGroup) : [];

  return {
    visibleTabs,
    visibleGroups,
    activeTab,
    activeGroup,
    groupTabs,
    openGroup: (groupId, setTab) => {
      const tabs = visibleTabs.filter((t) => t.group === groupId);
      if (!tabs.length) return;
      if (activeGroup === groupId && tabs.some((t) => t.id === activeTab)) return;
      setTab(tabs[0].id);
    },
  };
}
