import { Icon } from './Icon';
import { MenuBar, type MenuDef } from './MenuBar';

interface HeaderProps {
  menus: MenuDef[];
  theme: 'light' | 'dark' | 'system';
  onCycleTheme: () => void;
  online: boolean;
  onOpenPreferences: () => void;
  onToggleCases?: () => void;
  casesVisible?: boolean;
}

const THEME_LABEL: Record<HeaderProps['theme'], string> = {
  system: 'Theme: system',
  light: 'Theme: light',
  dark: 'Theme: dark',
};

export function Header({
  menus,
  theme,
  onCycleTheme,
  online,
  onOpenPreferences,
  onToggleCases,
  casesVisible = true,
}: HeaderProps) {
  const themeIcon = theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor';
  return (
    <header className="app-header workbench-header">
      <div className="header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="28" height="28">
              <defs>
                <linearGradient id="brand-bg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#0f172a" />
                  <stop offset="1" stopColor="#115e59" />
                </linearGradient>
              </defs>
              <rect width="64" height="64" rx="12" fill="url(#brand-bg)" />
              <path
                d="M14 44V20l9 14 9-14v24"
                fill="none"
                stroke="#f8fafc"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M36 36h4l3-10 4 20 3-10h4"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="brand-text">
            <h1>
              MAST<span>-web</span>
            </h1>
          </div>
        </div>

        {onToggleCases && (
          <button
            type="button"
            className="header-icon-btn cases-toggle"
            onClick={onToggleCases}
            aria-pressed={casesVisible}
            title={casesVisible ? 'Hide Cases view' : 'Show Cases view'}
            aria-label={casesVisible ? 'Hide Cases view' : 'Show Cases view'}
            data-testid="cases-toggle"
          >
            <Icon name="list" size={15} />
          </button>
        )}

        <MenuBar menus={menus} />

        <div className="header-status">
          <span className="header-chip" title="The MAST engine runs in your browser with WebAssembly">
            <Icon name="cpu" size={13} />
            <span className="chip-long">MAST 1.7.0.1 · WebAssembly</span>
            <span className="chip-short">WASM</span>
          </span>
          <span
            className={`header-chip ${online ? '' : 'chip-offline'}`}
            title={
              online
                ? 'The application works offline once loaded'
                : 'Offline: the application keeps working locally'
            }
            data-testid="connection-chip"
          >
            <Icon name={online ? 'database' : 'wifiOff'} size={13} />
            <span className="chip-long">{online ? 'Local · offline ready' : 'Offline'}</span>
          </span>
          <button
            type="button"
            className="header-icon-btn"
            onClick={onOpenPreferences}
            title="Preferences"
            aria-label="Open preferences"
            data-testid="preferences-button"
          >
            <Icon name="sliders" size={15} />
          </button>
          <button
            type="button"
            className="header-icon-btn"
            onClick={onCycleTheme}
            title={`${THEME_LABEL[theme]} (click to change)`}
            aria-label="Change color theme"
            data-testid="theme-toggle"
          >
            <Icon name={themeIcon} size={15} />
            <span className="theme-label">
              {theme === 'system' ? 'System' : theme === 'dark' ? 'Dark' : 'Light'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
