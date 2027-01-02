import type { ReactElement, SVGProps } from 'react';

export type IconName =
  | 'play'
  | 'check'
  | 'checkCircle'
  | 'shieldCheck'
  | 'shieldAlert'
  | 'alertTriangle'
  | 'alertOctagon'
  | 'info'
  | 'help'
  | 'fileText'
  | 'folderOpen'
  | 'download'
  | 'upload'
  | 'save'
  | 'copy'
  | 'trash'
  | 'history'
  | 'code'
  | 'sliders'
  | 'sun'
  | 'moon'
  | 'palette'
  | 'monitor'
  | 'loader'
  | 'x'
  | 'plus'
  | 'sparkles'
  | 'clock'
  | 'cpu'
  | 'arrowRight'
  | 'chevronLeft'
  | 'chevronRight'
  | 'chevronDown'
  | 'wifiOff'
  | 'ban'
  | 'list'
  | 'external'
  | 'database'
  | 'github'
  | 'diagram'
  | 'timeline'
  | 'wand';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  size?: number;
}

const PATHS: Record<IconName, ReactElement> = {
  play: <path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" stroke="none" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.2 9" />
    </>
  ),
  shieldCheck: (
    <>
      <path d="M12 3 5 6v5.5c0 4.4 2.9 7.6 7 9.5 4.1-1.9 7-5.1 7-9.5V6l-7-3Z" />
      <path d="m9 12 2.2 2.2L15.5 9.5" />
    </>
  ),
  shieldAlert: (
    <>
      <path d="M12 3 5 6v5.5c0 4.4 2.9 7.6 7 9.5 4.1-1.9 7-5.1 7-9.5V6l-7-3Z" />
      <path d="M12 8v5" />
      <path d="M12 16.5h.01" />
    </>
  ),
  alertTriangle: (
    <>
      <path d="M10.3 4.2 2.7 17.3a1.5 1.5 0 0 0 1.3 2.2h16a1.5 1.5 0 0 0 1.3-2.2L13.7 4.2a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4.5" />
      <path d="M12 17h.01" />
    </>
  ),
  alertOctagon: (
    <>
      <path d="M8.3 2.8h7.4l5.5 5.5v7.4l-5.5 5.5H8.3l-5.5-5.5V8.3l5.5-5.5Z" />
      <path d="M12 8v4.5" />
      <path d="M12 16h.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 8h.01" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.4 9.3a2.7 2.7 0 1 1 3.8 2.4c-.8.4-1.2.9-1.2 1.7" />
      <path d="M12 16.5h.01" />
    </>
  ),
  fileText: (
    <>
      <path d="M6 2.8h8l4.5 4.5v13.9H6V2.8Z" />
      <path d="M14 2.8v4.5h4.5" />
      <path d="M9 12h6M9 15.5h6M9 8.5h2.5" />
    </>
  ),
  folderOpen: (
    <>
      <path d="M3 7.5V5.2A1.2 1.2 0 0 1 4.2 4h5l2 2.2h7.6A1.2 1.2 0 0 1 20 7.4v2.1" />
      <path d="M3 9.5h18l-1.8 9.3H4.8L3 9.5Z" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 20h15" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5v-11" />
      <path d="m7.5 9 4.5-4.5L16.5 9" />
      <path d="M4.5 20h15" />
    </>
  ),
  save: (
    <>
      <path d="M4 4h13l3 3v13H4V4Z" />
      <path d="M8 4v5h7V4" />
      <path d="M8 20v-7h8v7" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="1.8" />
      <path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v10A1.5 1.5 0 0 0 5.5 17H8" />
    </>
  ),
  trash: (
    <>
      <path d="M4.5 7h15" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7 7.5 20h9L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 4v4.5H8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  code: (
    <>
      <path d="m8.5 7-5 5 5 5" />
      <path d="m15.5 7 5 5-5 5" />
      <path d="m13.5 4.5-3 15" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="9" cy="6" r="2" fill="var(--surface, #fff)" />
      <circle cx="15" cy="12" r="2" fill="var(--surface, #fff)" />
      <circle cx="8" cy="18" r="2" fill="var(--surface, #fff)" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.3A8.5 8.5 0 0 1 9.7 4 8.5 8.5 0 1 0 20 14.3Z" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18h1.6a2.4 2.4 0 0 0 1.7-4.1 2.4 2.4 0 0 1 1.7-4.1H18a3 3 0 0 0 3-3A7.7 7.7 0 0 0 12 3Z" />
      <path d="M7.5 10.5h.01M10 7h.01M14 7h.01M16.5 10.5h.01" />
      <circle cx="7.5" cy="10.5" r=".8" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7" r=".8" fill="currentColor" stroke="none" />
      <circle cx="14" cy="7" r=".8" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10.5" r=".8" fill="currentColor" stroke="none" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="1.8" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  loader: <path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M5.6 18.4l2.5-2.5M15.9 8.1l2.5-2.5" />,
  x: <path d="m5.5 5.5 13 13M18.5 5.5l-13 13" />,
  plus: <path d="M12 5v14M5 12h14" />,
  sparkles: (
    <>
      <path d="M12 3.5 13.7 9l5.3 1.7-5.3 1.8L12 18l-1.7-5.5L5 10.7 10.3 9 12 3.5Z" />
      <path d="M19 16.5v3M17.5 18h3M5 3.5v2M4 4.5h2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  cpu: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.8" />
      <path d="M9 2.5V6M15 2.5V6M9 18v3.5M15 18v3.5M2.5 9H6M2.5 15H6M18 9h3.5M18 15h3.5" />
    </>
  ),
  chevronLeft: <path d="m14.5 6-6 6 6 6" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  arrowRight: (
    <>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </>
  ),
  wifiOff: (
    <>
      <path d="M2.5 8.5a15.5 15.5 0 0 1 5-3.2M12 4.5c3.4 0 6.7 1.4 9.5 4" />
      <path d="M5.5 12.5a11 11 0 0 1 3-2M12 10c2.2 0 4.3.8 6 2.2" />
      <path d="M9 16a5 5 0 0 1 5.5-.7" />
      <path d="M12 20h.01M3.5 3.5l17 17" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.5 5.5 13 13" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h12M8 12h12M8 18h12" />
      <path d="M4 6h.01M4 12h.01M4 18h.01" />
    </>
  ),
  external: (
    <>
      <path d="M13 5h6v6" />
      <path d="M19 5 10 14" />
      <path d="M19 14v5H5V5h5" />
    </>
  ),
  github: (
    <path
      fill="currentColor"
      stroke="none"
      d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"
    />
  ),
  diagram: (
    <>
      <rect x="3" y="4" width="6" height="5" rx="1.2" />
      <rect x="15" y="4" width="6" height="5" rx="1.2" />
      <rect x="9" y="15" width="6" height="5" rx="1.2" />
      <path d="M9 6.5h6M6 9v3l6 3M18 9v3l-6 3" />
    </>
  ),
  timeline: (
    <>
      <path d="M3 4v16" />
      <rect x="6" y="5" width="8" height="3" rx="1.2" />
      <rect x="10" y="10.5" width="8" height="3" rx="1.2" />
      <rect x="8" y="16" width="6" height="3" rx="1.2" />
    </>
  ),
  wand: (
    <>
      <path d="m4 20 11-11" />
      <path d="m13.5 6.5 4 4" />
      <path d="M18 3.5v3M16.5 5h3M6 3.5v2M5 4.5h2M19.5 13.5v2M18.5 14.5h2" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="7.5" ry="3" />
      <path d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
      <path d="M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6" />
    </>
  ),
};

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
