// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Theme and motion (ADR 0007 points 3–4). Light, dark or follow the system, applied as the `dark` class
 * on the root element. The choice is stored per user through `updateCurrentUser` (the shell binds it
 * with `useStoredTheme`). Following the system is the default (TOKENS.md › Themes): it is the theme
 * before sign-in and for every account on "system", and it tracks the system's changes live. Light or
 * dark is the person's override, kept by user decision over the HIG (2026-12-27).
 *
 * **The first paint.** `public/theme-boot.js` sets the class before the app loads, from the system or
 * from a copy of a light or dark choice kept on this device (`THEME_KEY`). This provider writes that
 * copy whenever the theme changes, chosen here or adopted from the account, and drops it for "system";
 * it also starts from it, so the app's first render agrees with the first paint.
 *
 * **Signed in, the account's stored value is the choice, and the UI never rewrites it** (oaf-ui#143,
 * A16). oaf-api creates every account with `theme = "system"`, so a new account follows the system.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type ThemeChoice = "light" | "dark" | "system";

/** The theme before sign-in with no kept choice (a signed-in account has its own stored value; see above). */
export const DEFAULT_THEME: ThemeChoice = "system";

/** The device's copy of a light or dark choice, read by `public/theme-boot.js` for the first paint. */
export const THEME_KEY = "oaf.theme";

/** The light or dark choice kept on this device, if any. Storage can be blocked: then there is none. */
export function keptTheme(): ThemeChoice | null {
  try {
    const kept = window.localStorage.getItem(THEME_KEY);
    return kept === "light" || kept === "dark" ? kept : null;
  } catch {
    return null;
  }
}

function keepTheme(theme: ThemeChoice): void {
  try {
    if (theme === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Blocked storage: the first paint follows the system, and the app corrects it once it loads.
  }
}

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Whether a media query matches now, followed as it changes (a window moved to another screen, a mouse plugged in). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** M16: whether the person asked for less motion. Every animation honours it. */
export function useReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}

interface ThemeContextValue {
  theme: ThemeChoice;
  resolved: "light" | "dark";
  setTheme(theme: ThemeChoice): void;
  bindStore(stored: ThemeChoice, onStore: (theme: ThemeChoice) => unknown): () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * One per app, at the root. Before sign-in it is the kept choice or the default (follow the system); the
 * shell binds the user's store.
 */
export function ThemeProvider(props: { initial?: ThemeChoice; children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(() => props.initial ?? keptTheme() ?? DEFAULT_THEME);
  const store = useRef<((theme: ThemeChoice) => unknown) | null>(null);
  const systemDark = useMediaQuery(DARK_QUERY);
  const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    // WebKit can leave some elements in the old theme when the class flips in the same task as a
    // form control's value is set (a Radix Select inside a form sets its hidden native select's
    // value in a layout effect): the ancestors of that control kept the light background under
    // dark text. Reading layout here makes the engine restyle the whole tree against the new class.
    void document.documentElement.offsetHeight;
  }, [resolved]);
  useEffect(() => keepTheme(theme), [theme]);
  // Another open tab changed the choice (its copy on this device moved): follow it here too, without storing it
  // again, since that tab stored it. Writing the same copy back fires no event, so the tabs do not echo.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY && e.key !== null) return;
      setThemeState(keptTheme() ?? "system");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    void store.current?.(next);
  }, []);
  const bindStore = useCallback((stored: ThemeChoice, onStore: (theme: ThemeChoice) => unknown) => {
    setThemeState(stored);
    store.current = onStore;
    return () => {
      if (store.current === onStore) store.current = null;
    };
  }, []);
  const value = useMemo(() => ({ theme, resolved, setTheme, bindStore }), [theme, resolved, setTheme, bindStore]);
  return <ThemeContext.Provider value={value}>{props.children}</ThemeContext.Provider>;
}

function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme needs a <ThemeProvider>");
  return ctx;
}

/** M16: `useTheme()`. */
export function useTheme(): { theme: ThemeChoice; resolved: "light" | "dark"; setTheme(t: ThemeChoice): void } {
  const { theme, resolved, setTheme } = useThemeContext();
  return { theme, resolved, setTheme };
}

/** The shell's half of "stored per user": adopt the user's stored theme and store every change. */
export function useStoredTheme(stored: ThemeChoice, onStore: (theme: ThemeChoice) => unknown): void {
  const { bindStore } = useThemeContext();
  useEffect(() => bindStore(stored, onStore), [bindStore, stored, onStore]);
}
