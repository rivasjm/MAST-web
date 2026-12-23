import { Icon } from './Icon';

interface HeaderProps {
  view: 'editor' | 'historial';
  onNavigate: (view: 'editor' | 'historial') => void;
  historyCount: number;
  theme: 'light' | 'dark' | 'system';
  onCycleTheme: () => void;
  online: boolean;
}

const THEME_LABEL: Record<HeaderProps['theme'], string> = {
  system: 'Tema: sistema',
  light: 'Tema: claro',
  dark: 'Tema: oscuro',
};

export function Header({
  view,
  onNavigate,
  historyCount,
  theme,
  onCycleTheme,
  online,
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
            <p>Análisis de tiempo real en el navegador</p>
          </div>
        </div>

        <nav className="header-nav" aria-label="Secciones principales">
          <button
            type="button"
            className={`nav-tab ${view === 'editor' ? 'active' : ''}`}
            onClick={() => onNavigate('editor')}
            aria-current={view === 'editor' ? 'page' : undefined}
          >
            <Icon name="code" size={16} />
            Editor
          </button>
          <button
            type="button"
            className={`nav-tab ${view === 'historial' ? 'active' : ''}`}
            onClick={() => onNavigate('historial')}
            aria-current={view === 'historial' ? 'page' : undefined}
            data-testid="nav-history"
          >
            <Icon name="history" size={16} />
            Historial
            {historyCount > 0 && <span className="nav-count">{historyCount}</span>}
          </button>
        </nav>

        <div className="header-status">
          <span className="header-chip" title="El motor MAST se ejecuta en tu navegador con WebAssembly">
            <Icon name="cpu" size={14} />
            <span className="chip-long">MAST 1.7.0.1 · WebAssembly</span>
            <span className="chip-short">WASM</span>
          </span>
          <span
            className={`header-chip ${online ? '' : 'chip-offline'}`}
            title={
              online
                ? 'La aplicación funciona sin conexión una vez cargada'
                : 'Sin conexión: la aplicación sigue funcionando en local'
            }
            data-testid="connection-chip"
          >
            <Icon name={online ? 'database' : 'wifiOff'} size={14} />
            <span className="chip-long">{online ? 'Local · offline listo' : 'Sin conexión'}</span>
          </span>
          <button
            type="button"
            className="header-icon-btn"
            onClick={onCycleTheme}
            title={`${THEME_LABEL[theme]} (pulsa para cambiar)`}
            aria-label="Cambiar tema de color"
            data-testid="theme-toggle"
          >
            <Icon name={themeIcon} size={17} />
            <span className="theme-label">{theme === 'system' ? 'Sistema' : theme === 'dark' ? 'Oscuro' : 'Claro'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
