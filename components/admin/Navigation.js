'use client';

export function GroupNav({ groups, activeGroup, onOpen }) {
  return (
    <nav className="group-nav" aria-label="Разделы">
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

export function SectionNav({ tabs, activeTab, onSelect }) {
  return (
    <nav className="section-nav" aria-label="Подразделы">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`section-btn ${activeTab === t.id ? 'active' : ''}`}
          onClick={() => onSelect(t.id)}
          aria-current={activeTab === t.id ? 'page' : undefined}
        >
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
