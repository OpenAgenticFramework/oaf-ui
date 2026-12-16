// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Theme and motion (ADR 0007 points 3–4). Light, dark or follow the system, applied as the `dark` class
 * on the root element. The choice is stored per user through `updateCurrentUser` (the shell binds it
 * with `useStoredTheme`). Dark is the default (UX redesign v1.5): it is the theme before sign-in, and
 * index.html starts with the class so the first paint is already dark.
 *
 * **Signed in, the account's stored value is the choice, and the UI never rewrites it** (oaf-ui#143,
 * A16). oaf-api creates every account with `theme = "system"`, and nothing in `/v1/me` tells that
 * starting value apart from a "Follow the system" somebody chose, so a new account follows the system
 * once signed in. Overwriting it here would overwrite real choices too; a new account starting dark
 * is the API's half (its column default, or a value meaning "not chosen").
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type ThemeChoice = "light" | "dark" | "system";

/** The theme before sign-in (a signed-in account has its own stored value; see above). */
export const DEFAULT_THEME: ThemeChoice = "dark";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function useMediaQuery(query: string): boolean {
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

/** One per app, at the root. Before sign-in it is the default (dark); the shell binds the user's store. */
export function ThemeProvider(props: { initial?: ThemeChoice; children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(props.initial ?? DEFAULT_THEME);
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
