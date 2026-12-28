// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The theme's default, the device's kept choice and where the default stops applying (TOKENS.md ›
 * Themes; oaf-ui#143, A16). Following the system is the default, before sign-in and for an account on
 * "system", and it tracks the system live. Light or dark is the person's override: kept on this device
 * for the first paint (`public/theme-boot.js`), and stored on the account, which the UI never rewrites.
 */
import { act, render, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { useEffect } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DEFAULT_THEME, THEME_KEY, ThemeProvider, keptTheme, useStoredTheme, useTheme, type ThemeChoice } from "./theme";

/** A system whose appearance the test can change while the app runs, as the Auto setting does. */
function mockSystem(dark: boolean) {
  const system = { dark, listeners: new Set<() => void>() };
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return query === "(prefers-color-scheme: dark)" ? system.dark : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, cb: () => void) => {
          if (query === "(prefers-color-scheme: dark)") system.listeners.add(cb);
        },
        removeEventListener: (_: string, cb: () => void) => system.listeners.delete(cb),
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  return {
    set(next: boolean) {
      system.dark = next;
      for (const cb of system.listeners) cb();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove("dark");
});

function Shown({ onTheme }: { onTheme: (t: ThemeChoice) => void }) {
  const { theme } = useTheme();
  useEffect(() => onTheme(theme), [theme, onTheme]);
  return null;
}

function Chooser({ to }: { to: (set: (t: ThemeChoice) => void) => void }) {
  const { setTheme } = useTheme();
  useEffect(() => to(setTheme), [to, setTheme]);
  return null;
}

function Signedin({ stored, onStore }: { stored: ThemeChoice; onStore: (t: ThemeChoice) => unknown }) {
  useStoredTheme(stored, onStore);
  return null;
}

const isDark = () => document.documentElement.classList.contains("dark");

describe("before sign-in", () => {
  test.each([
    [false, "light"],
    [true, "dark"],
  ])("with no kept choice the theme follows the system (system dark: %s, so %s)", async (dark) => {
    mockSystem(dark);
    expect(DEFAULT_THEME).toBe("system");
    const seen = vi.fn();
    render(
      <ThemeProvider>
        <Shown onTheme={seen} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(isDark()).toBe(dark));
    expect(seen).toHaveBeenLastCalledWith("system");
  });

  test("following the system tracks its changes while the app runs", async () => {
    const system = mockSystem(false);
    render(<ThemeProvider>{null}</ThemeProvider>);
    await waitFor(() => expect(isDark()).toBe(false));
    act(() => system.set(true));
    await waitFor(() => expect(isDark()).toBe(true));
    act(() => system.set(false));
    await waitFor(() => expect(isDark()).toBe(false));
  });

  test("a light or dark choice kept on this device wins over the system, and ignores its changes", async () => {
    const system = mockSystem(false);
    localStorage.setItem(THEME_KEY, "dark");
    const seen = vi.fn();
    render(
      <ThemeProvider>
        <Shown onTheme={seen} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(isDark()).toBe(true));
    expect(seen).toHaveBeenLastCalledWith("dark");
    act(() => system.set(true));
    act(() => system.set(false));
    expect(isDark()).toBe(true);
  });

  test("a kept value that is not light or dark is no choice", () => {
    localStorage.setItem(THEME_KEY, "sepia");
    expect(keptTheme()).toBeNull();
    localStorage.setItem(THEME_KEY, "system");
    expect(keptTheme()).toBeNull();
  });
});

describe("the device's copy of the choice", () => {
  test("choosing light or dark keeps it; choosing to follow the system drops it", async () => {
    mockSystem(true);
    let set: (t: ThemeChoice) => void = () => {};
    render(
      <ThemeProvider>
        <Chooser to={(s) => (set = s)} />
      </ThemeProvider>,
    );
    act(() => set("light"));
    await waitFor(() => expect(localStorage.getItem(THEME_KEY)).toBe("light"));
    expect(isDark()).toBe(false);
    act(() => set("dark"));
    await waitFor(() => expect(localStorage.getItem(THEME_KEY)).toBe("dark"));
    act(() => set("system"));
    await waitFor(() => expect(localStorage.getItem(THEME_KEY)).toBeNull());
    expect(isDark()).toBe(true);
  });

  test("the account's stored value replaces the copy when it is adopted", async () => {
    mockSystem(false);
    localStorage.setItem(THEME_KEY, "light");
    const { rerender } = render(
      <ThemeProvider>
        <Signedin stored="dark" onStore={vi.fn()} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(localStorage.getItem(THEME_KEY)).toBe("dark"));
    rerender(
      <ThemeProvider>
        <Signedin stored="system" onStore={vi.fn()} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(localStorage.getItem(THEME_KEY)).toBeNull());
  });

  test("a choice made in another open tab is followed here at once, and not stored again", async () => {
    mockSystem(false);
    const onStore = vi.fn();
    render(
      <ThemeProvider>
        <Signedin stored="light" onStore={onStore} />
      </ThemeProvider>,
    );
    await waitFor(() => expect(isDark()).toBe(false));
    // The other tab writes its copy; this tab hears it through the storage event.
    localStorage.setItem(THEME_KEY, "dark");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: "dark" }));
    });
    await waitFor(() => expect(isDark()).toBe(true));
    // Back to following the system there: the copy is gone, so this tab follows the (light) system.
    localStorage.removeItem(THEME_KEY);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: null }));
    });
    await waitFor(() => expect(isDark()).toBe(false));
    expect(onStore).not.toHaveBeenCalled();
  });

  test("blocked storage leaves the theme following the system", async () => {
    mockSystem(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(keptTheme()).toBeNull();
    render(<ThemeProvider>{null}</ThemeProvider>);
    await waitFor(() => expect(isDark()).toBe(true));
  });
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
  await waitFor(() => expect(isDark()).toBe(false));
  // The UI does not overwrite the account's value with its own default.
  expect(onStore).not.toHaveBeenCalled();
});

describe("the first paint (public/theme-boot.js)", () => {
  const boot = readFileSync("public/theme-boot.js", "utf8");
  const run = () => new Function(boot)();

  test.each([
    [null, false, false],
    [null, true, true],
    ["light", true, false],
    ["dark", false, true],
    ["system", true, true],
  ])("kept %s on a system dark=%s paints dark=%s", (kept, systemDark, dark) => {
    mockSystem(systemDark);
    document.documentElement.classList.toggle("dark", !dark);
    if (kept) localStorage.setItem(THEME_KEY, kept);
    run();
    expect(isDark()).toBe(dark);
  });

  test("reads the key the provider writes", () => {
    expect(boot).toContain(`"${THEME_KEY}"`);
  });

  test("blocked storage paints the system's appearance", () => {
    mockSystem(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    run();
    expect(isDark()).toBe(true);
  });
});
