export const THEME_IDS = [
  'light',
  'dark',
  'ocean',
  'forest',
  'sunset',
  'midnight',
  'rose',
  'paper',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];
export type ThemeScheme = 'light' | 'dark';
export type ThemePreference = ThemeId | 'system';

export interface ThemeDefinition {
  id: ThemeId;
  label: string;
  scheme: ThemeScheme;
  description: string;
  swatch: {
    background: string;
    surface: string;
    accent: string;
    text: string;
  };
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'light',
    label: 'Light',
    scheme: 'light',
    description: 'Clean neutral workbench with steel-blue accents.',
    swatch: {
      background: '#e9edf2',
      surface: '#ffffff',
      accent: '#1f5f99',
      text: '#16202b',
    },
  },
  {
    id: 'dark',
    label: 'Dark',
    scheme: 'dark',
    description: 'Low-light slate surfaces with cool blue accents.',
    swatch: {
      background: '#0e141a',
      surface: '#151d26',
      accent: '#6aa8dd',
      text: '#e7eef5',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    scheme: 'dark',
    description: 'Deep navy depths with bright cyan highlights.',
    swatch: {
      background: '#071a26',
      surface: '#0d2534',
      accent: '#38bdf8',
      text: '#e4f2fa',
    },
  },
  {
    id: 'forest',
    label: 'Forest',
    scheme: 'dark',
    description: 'Dark woodland greens with fresh leaf accents.',
    swatch: {
      background: '#0a1510',
      surface: '#102219',
      accent: '#4ade80',
      text: '#e6f2eb',
    },
  },
  {
    id: 'sunset',
    label: 'Sunset',
    scheme: 'dark',
    description: 'Warm plum shadows with glowing orange accents.',
    swatch: {
      background: '#1a1014',
      surface: '#24161c',
      accent: '#fb923c',
      text: '#fae9ef',
    },
  },
  {
    id: 'midnight',
    label: 'Midnight',
    scheme: 'dark',
    description: 'Near-black indigo with violet highlights.',
    swatch: {
      background: '#06070f',
      surface: '#0d1020',
      accent: '#a78bfa',
      text: '#eceeff',
    },
  },
  {
    id: 'rose',
    label: 'Rose',
    scheme: 'light',
    description: 'Soft pink paper with berry accents.',
    swatch: {
      background: '#f6ebf1',
      surface: '#fffafd',
      accent: '#b83280',
      text: '#2b1a24',
    },
  },
  {
    id: 'paper',
    label: 'Paper',
    scheme: 'light',
    description: 'Warm sepia parchment with amber ink accents.',
    swatch: {
      background: '#efe5cf',
      surface: '#fbf5e8',
      accent: '#9a5b13',
      text: '#2a2118',
    },
  },
];

export const DEFAULT_THEME: ThemeId = 'light';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || isThemeId(value);
}

export function getTheme(id: ThemeId): ThemeDefinition {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export function resolveTheme(theme: ThemePreference, systemDark: boolean): ThemeId {
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

export function getNextTheme(id: ThemeId): ThemeId {
  const index = THEME_IDS.indexOf(id);
  return THEME_IDS[(index + 1) % THEME_IDS.length];
}
