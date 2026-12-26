import { Icon } from './Icon';
import { MenuBar, type MenuDef } from './MenuBar';

interface HeaderProps {
  menus: MenuDef[];
  theme: 'light' | 'dark';
  onCycleTheme: () => void;
  online: boolean;
  onOpenPreferences: () => void;
  onOpenEngineInfo: () => void;
}

const THEME_LABEL: Record<HeaderProps['theme'], string> = {
  light: 'Theme: light',
  dark: 'Theme: dark',
};

export function Header({
  menus,
  theme,
  onCycleTheme,
  online,
  onOpenPreferences,
  onOpenEngineInfo,
}: HeaderProps) {
  const themeIcon = theme === 'dark' ? 'moon' : 'sun';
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

        <MenuBar menus={menus} />

        <div className="header-status">
          <button
            type="button"
            className="header-chip header-chip-button"
            onClick={onOpenEngineInfo}
            aria-haspopup="dialog"
            title="About the MAST WebAssembly engine, attribution and license"
            data-testid="engine-chip"
          >
            <Icon name="cpu" size={13} />
            <span className="chip-long">MAST 1.7.0.1 · WebAssembly</span>
            <span className="chip-short">WASM</span>
          </button>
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
            title={`${THEME_LABEL[theme]} (click to switch to ${
              theme === 'dark' ? 'light' : 'dark'
            })`}
            aria-label={`Change color theme (currently ${theme}, click to switch to ${
              theme === 'dark' ? 'light' : 'dark'
            })`}
            data-testid="theme-toggle"
          >
            <Icon name={themeIcon} size={15} />
            <span className="theme-label">
              {theme === 'dark' ? 'Dark' : 'Light'}
            </span>
          </button>
          <a
            className="header-icon-btn header-github-link"
            href="https://github.com/rivasjm/MAST-web"
            target="_blank"
            rel="noreferrer"
            title="Open MAST-web on GitHub"
            aria-label="Open MAST-web repository on GitHub"
            data-testid="github-link"
          >
            <Icon name="github" size={15} />
          </a>
        </div>
      </div>
    </header>
  );
}
