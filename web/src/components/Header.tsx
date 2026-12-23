import { Icon } from './Icon';

interface HeaderProps {
  view: 'workspace' | 'history';
  onNavigate: (view: 'workspace' | 'history') => void;
  historyCount: number;
  theme: 'light' | 'dark' | 'system';
  onCycleTheme: () => void;
  online: boolean;
  onToggleSidebar?: () => void;
  sidebarOpen?: boolean;
}

const THEME_LABEL: Record<HeaderProps['theme'], string> = {
  system: 'Theme: system',
  light: 'Theme: light',
  dark: 'Theme: dark',
};

export function Header({
  view,
  onNavigate,
  historyCount,
  theme,
  onCycleTheme,
  online,
  onToggleSidebar,
  sidebarOpen = false,
}: HeaderProps) {
  const themeIcon = theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'monitor';
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="38" height="38">
              <defs>
                <linearGradient id="brand-bg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#0f172a" />
                  <stop offset="1" stopColor="#115e59" />
                </linearGradient>
              </defs>
              <rect width="64" height="64" rx="15" fill="url(#brand-bg)" />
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
            <p>Real-time analysis in the browser</p>
          </div>
        </div>

        {onToggleSidebar && (
          <button
            type="button"
            className="header-icon-btn explorer-toggle"
            onClick={onToggleSidebar}
            aria-expanded={sidebarOpen}
            aria-controls="system-explorer"
            aria-label={sidebarOpen ? 'Close systems sidebar' : 'Open systems sidebar'}
            title="Systems"
            data-testid="explorer-toggle"
          >
            <Icon name="list" size={18} />
          </button>
        )}

        <nav className="header-nav" aria-label="Main sections">
          <button
            type="button"
            className={`nav-tab ${view === 'workspace' ? 'active' : ''}`}
            onClick={() => onNavigate('workspace')}
            aria-current={view === 'workspace' ? 'page' : undefined}
            data-testid="nav-workspace"
          >
            <Icon name="code" size={16} />
            Workspace
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'history' ? 'active' : ''}`}
            onClick={() => onNavigate('history')}
            aria-current={view === 'history' ? 'page' : undefined}
            data-testid="nav-history"
          >
            <Icon name="history" size={16} />
            History
            {historyCount > 0 && <span className="nav-count">{historyCount}</span>}
          </button>
        </nav>

        <div className="header-status">
          <span className="header-chip" title="The MAST engine runs in your browser with WebAssembly">
            <Icon name="cpu" size={14} />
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
            <Icon name={online ? 'database' : 'wifiOff'} size={14} />
            <span className="chip-long">{online ? 'Local · offline ready' : 'Offline'}</span>
          </span>
          <button
            type="button"
            className="header-icon-btn"
            onClick={onCycleTheme}
            title={`${THEME_LABEL[theme]} (click to change)`}
            aria-label="Change color theme"
            data-testid="theme-toggle"
          >
            <Icon name={themeIcon} size={17} />
            <span className="theme-label">{theme === 'system' ? 'System' : theme === 'dark' ? 'Dark' : 'Light'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
