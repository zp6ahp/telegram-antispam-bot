'use client';
import type { AsbNavItem } from '@/types/ui.ts';

import { useI18n } from '../i18n/I18nProvider';

export interface GroupNavProps {
  groups: AsbNavItem[];
  activeGroup: string | null;
  onOpen: (groupId: string) => void;
}

export function GroupNav({ groups, activeGroup, onOpen }: GroupNavProps) {
  const { t } = useI18n();
  return (
    <nav className="group-nav" aria-label={t('nav.groups.aria')}>
      {groups.map((g) => (
        <button
          key={g.id}
          type="button"
          className={`group-btn ${activeGroup === g.id ? 'active' : ''}`}
          onClick={() => onOpen(g.id)}
          aria-current={activeGroup === g.id ? 'true' : undefined}
        >
          <span className="tab-icon" aria-hidden="true">
            {g.icon}
          </span>
          <span>{g.label}</span>
        </button>
      ))}
    </nav>
  );
}

export interface SectionNavProps {
  tabs: AsbNavItem[];
  activeTab: string;
  onSelect: (id: string) => void;
}

export function SectionNav({ tabs, activeTab, onSelect }: SectionNavProps) {
  const { t } = useI18n();
  return (
    <nav className="section-nav" aria-label={t('nav.sections.aria')}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={`section-btn ${activeTab === tab.id ? 'active' : ''}`}
          onClick={() => onSelect(tab.id)}
          aria-current={activeTab === tab.id ? 'page' : undefined}
        >
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
