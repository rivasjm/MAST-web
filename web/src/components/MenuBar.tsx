import { useEffect, useRef, useState } from 'react';

export interface MenuItemDef {
  label: string;
  action: () => void;
  disabled?: boolean;
  separatorBefore?: boolean;
  testId?: string;
}

export interface MenuDef {
  label: string;
  items: MenuItemDef[];
  testId?: string;
}

export function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onDocClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  return (
    <div className="menubar" ref={rootRef} role="menubar" aria-label="Application menu">
      {menus.map((menu) => (
        <div className="menubar-item-wrap" key={menu.label}>
          <button
            type="button"
            className={`menubar-item ${openMenu === menu.label ? 'open' : ''}`}
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={openMenu === menu.label}
            onClick={() =>
              setOpenMenu((current) => (current === menu.label ? null : menu.label))
            }
            data-testid={menu.testId}
          >
            {menu.label}
          </button>
          {openMenu === menu.label && (
            <div className="menubar-dropdown" role="menu">
              {menu.items.map((item) => (
                <div key={item.label}>
                  {item.separatorBefore && <div className="menubar-separator" />}
                  <button
                    type="button"
                    role="menuitem"
                    className="menubar-action"
                    disabled={item.disabled}
                    data-testid={item.testId}
                    onClick={() => {
                      setOpenMenu(null);
                      item.action();
                    }}
                  >
                    {item.label}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
