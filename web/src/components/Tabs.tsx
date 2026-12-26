import { Fragment, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
  testId?: string;
  disabled?: boolean;
  title?: string;
  className?: string;
  separatorBefore?: boolean;
}

interface TabsProps<T extends string> {
  tabs: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  idPrefix: string;
  className?: string;
  tabClassName?: string;
  activeClassName?: string;
}

/**
 * Accessible tab list with roving tabindex and arrow/Home/End keyboard
 * navigation. Panels link back with role="tabpanel" and aria-labelledby.
 */
export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  idPrefix,
  className = 'tabs',
  tabClassName = 'tab',
  activeClassName = 'active',
}: TabsProps<T>) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabled = tabs
      .map((tab, tabIndex) => ({ tab, tabIndex }))
      .filter((entry) => !entry.tab.disabled);
    if (enabled.length === 0) return;
    const current = enabled.findIndex((entry) => entry.tabIndex === index);
    let nextPosition = current >= 0 ? current : 0;
    if (event.key === 'ArrowRight') {
      nextPosition = (nextPosition + 1) % enabled.length;
    } else if (event.key === 'ArrowLeft') {
      nextPosition = (nextPosition - 1 + enabled.length) % enabled.length;
    } else if (event.key === 'Home') {
      nextPosition = 0;
    } else if (event.key === 'End') {
      nextPosition = enabled.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const next = enabled[nextPosition].tab;
    onChange(next.id);
    const target = document.getElementById(`${idPrefix}-tab-${next.id}`);
    target?.focus();
  };

  return (
    <div className={className} role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab, index) => {
        const selected = active === tab.id;
        return (
          <Fragment key={tab.id}>
            {tab.separatorBefore && (
              <span
                className="tab-separator"
                role="separator"
                aria-orientation="vertical"
                aria-hidden="true"
              />
            )}
            <button
              id={`${idPrefix}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`${tabClassName} ${tab.className ?? ''} ${selected ? activeClassName : ''}`}
              disabled={tab.disabled}
              title={tab.title}
              aria-disabled={tab.disabled || undefined}
              onClick={() => {
                if (tab.disabled) return;
                onChange(tab.id);
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              data-testid={tab.testId}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idPrefix,
  id,
  active,
  children,
  className = 'tab-panel',
}: {
  idPrefix: string;
  id: string;
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  if (!active) return null;
  return (
    <div
      id={`${idPrefix}-panel-${id}`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-${id}`}
      className={className}
    >
      {children}
    </div>
  );
}
