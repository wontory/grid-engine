import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

export type Theme = 'light' | 'dark';

// index.html reads the same key and media query to set the theme before the first paint.
const STORAGE_KEY = 'grid-engine-theme';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

const subscribeToSystem = (onChange: () => void) => {
  darkQuery.addEventListener('change', onChange);
  return () => darkQuery.removeEventListener('change', onChange);
};
const systemTheme = (): Theme => (darkQuery.matches ? 'dark' : 'light');

// Storage throws when the browser blocks it; the choice then lasts until a reload.
const readChoice = (): Theme | null => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
};
const saveChoice = (theme: Theme) => {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Not persisted.
  }
};

/** The theme picked by the user, or the system's (followed live) until they pick one. */
export function useTheme(): [Theme, (theme: Theme) => void] {
  const system = useSyncExternalStore(subscribeToSystem, systemTheme);
  const [choice, setChoice] = useState(readChoice);
  const setTheme = (theme: Theme) => {
    setChoice(theme);
    saveChoice(theme);
  };
  return [choice ?? system, setTheme];
}

export interface ThemeProviderProps {
  theme: Theme;
  children?: ReactNode;
}

/**
 * Applies a theme to the whole document, so portalled layers (menus, dialogs) get it too.
 * `color-scheme` makes what the tokens do not paint (native scrollbars, caret, autofill)
 * follow it as well.
 */
export function ThemeProvider({ theme, children }: ThemeProviderProps) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.pandaTheme = theme;
    root.style.colorScheme = theme;
  }, [theme]);
  return children;
}
