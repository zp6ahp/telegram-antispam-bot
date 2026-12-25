'use client';
import type { AsbPublicUser } from '@/types/domain.ts';
import type { AsbNavItem } from '@/types/ui.ts';

import { GROUPS, TABS } from './constants';
import { useI18n } from '../i18n/I18nProvider';

/** Вычисляет доступные разделы/подразделы и переключение групп. */
export default function useAdminNavigation({ tab, user }: { tab: string; user: AsbPublicUser | null | undefined }) {
  const { t } = useI18n();
  const localize = (item: AsbNavItem): AsbNavItem => ({ ...item, label: t(item.labelKey) });
  const visibleTabs = TABS.filter((tabItem) => !tabItem.globalOnly || user?.global).map(localize);
  const visibleGroups = GROUPS.filter((g) => !g.globalOnly || user?.global).map(localize);
  const activeTab = tab === 'overview' || visibleTabs.some((tItem) => tItem.id === tab) ? tab : 'overview';
  const activeGroup =
    activeTab === 'overview' ? null : visibleTabs.find((tItem) => tItem.id === activeTab)?.group || null;
  const groupTabs = activeGroup ? visibleTabs.filter((tItem) => tItem.group === activeGroup) : [];

  return {
    visibleGroups,
    activeTab,
    activeGroup,
    groupTabs,
    openGroup: (groupId: string, setTab: (tab: string) => void) => {
      const tabs = visibleTabs.filter((tItem) => tItem.group === groupId);
      if (!tabs.length) return;
      if (activeGroup === groupId && tabs.some((tItem) => tItem.id === activeTab)) return;
      setTab(tabs[0].id);
    },
  };
}
