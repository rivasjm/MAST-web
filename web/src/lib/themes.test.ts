import { describe, expect, it } from 'vitest';
import {
  THEMES,
  THEME_IDS,
  getNextTheme,
  getTheme,
  isThemeId,
  isThemePreference,
  resolveTheme,
  type ThemeId,
} from './themes';
import { DEFAULT_PREFERENCES, PREFS_KEY, loadPreferences, savePreferences } from './storage';

describe('color themes', () => {
  it('defines unique light and dark color themes', () => {
    expect(THEMES).toHaveLength(THEME_IDS.length);
    expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
    expect(THEMES.some((theme) => theme.scheme === 'light')).toBe(true);
    expect(THEMES.some((theme) => theme.scheme === 'dark')).toBe(true);
    for (const theme of THEMES) {
      expect(theme.label.length).toBeGreaterThan(0);
      expect(theme.description.length).toBeGreaterThan(0);
      expect(theme.swatch.background).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.swatch.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('resolves system preference and cycles through all themes', () => {
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('ocean', false)).toBe('ocean');
    const visited = new Set<string>();
    let current: ThemeId = 'light';
    for (let i = 0; i < THEME_IDS.length; i += 1) {
      visited.add(current);
      current = getNextTheme(current);
    }
    expect(Array.from(visited)).toEqual(Array.from(THEME_IDS));
    expect(current).toBe('light');
    expect(getTheme('forest').label).toBe('Forest');
  });

  it('validates stored preferences and preserves custom themes', () => {
    expect(isThemeId('midnight')).toBe(true);
    expect(isThemeId('neon')).toBe(false);
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('paper')).toBe(true);
    expect(isThemePreference('bogus')).toBe(false);
    expect(isThemePreference(null)).toBe(false);

    const values = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, String(value)),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
      key: () => null,
      length: 0,
    };
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      value: fakeStorage,
      configurable: true,
    });
    try {
      savePreferences({ ...DEFAULT_PREFERENCES, theme: 'forest' });
      expect(loadPreferences().theme).toBe('forest');
      values.set(PREFS_KEY, JSON.stringify({ theme: 'not-a-theme' }));
      expect(loadPreferences().theme).toBe('system');
    } finally {
      if (original) {
        Object.defineProperty(globalThis, 'localStorage', original);
      } else {
        delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    }
  });
});
