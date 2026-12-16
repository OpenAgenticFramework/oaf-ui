// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The theme's default and where it stops applying (oaf-ui#143, A16). Dark is the ds's default for
 * somebody who has not chosen; once signed in, the account's stored value is the choice and the UI
 * never rewrites it. oaf-api creates every account with `theme = "system"`, which the UI cannot tell
 * apart from a chosen "Follow the system": making a new account dark is the API's half.
 */
import { render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { DEFAULT_THEME, ThemeProvider, useStoredTheme, useTheme, type ThemeChoice } from "./theme";

function mockSystem(dark: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query === "(prefers-color-scheme: dark)" ? dark : false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

function Shown({ onTheme }: { onTheme: (t: ThemeChoice) => void }) {
  const { theme } = useTheme();
  useEffect(() => onTheme(theme), [theme, onTheme]);
  return null;
}

function Signedin({ stored, onStore }: { stored: ThemeChoice; onStore: (t: ThemeChoice) => unknown }) {
  useStoredTheme(stored, onStore);
  return null;
}

test("before sign-in the theme is dark, whatever the system prefers", async () => {
  mockSystem(false);
  expect(DEFAULT_THEME).toBe("dark");
  const seen = vi.fn();
  render(
    <ThemeProvider>
      <Shown onTheme={seen} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  expect(seen).toHaveBeenLastCalledWith("dark");
});

test("signed in, the account's stored value is the choice, and adopting it stores nothing", async () => {
  mockSystem(false);
  const onStore = vi.fn();
  render(
    <ThemeProvider>
      <Signedin stored="system" onStore={onStore} />
    </ThemeProvider>,
  );
  // "Follow the system" on a light system: light, as the account says.
  await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
  // The UI does not overwrite the account's value with its own default.
  expect(onStore).not.toHaveBeenCalled();
});
