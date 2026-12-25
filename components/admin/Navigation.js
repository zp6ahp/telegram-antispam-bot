'use client';

import { useI18n } from '../i18n/I18nProvider';

export function GroupNav(/** @type {any} */ { groups, activeGroup, onOpen }) {
  const { t } = useI18n();
  return (
    <nav className="group-nav" aria-label={t('nav.groups.aria')}>
      {groups.map((/** @type {any} */ g) => (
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

export function SectionNav(/** @type {any} */ { tabs, activeTab, onSelect }) {
  const { t } = useI18n();
  return (
    <nav className="section-nav" aria-label={t('nav.sections.aria')}>
      {tabs.map((/** @type {any} */ tab) => (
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
