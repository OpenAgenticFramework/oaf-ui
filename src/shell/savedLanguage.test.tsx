// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The shell and the person's language, now that a language's words are fetched before it shows (oaf-ui#13):
 * the first paint waits for the saved language rather than painting the browser's and switching, and a change
 * of language is saved only once its words are in (review of #456, P1-1 and P2-1).
 */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Suspense } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { SessionHolder } from "../api/session";
import { i18n } from "../i18n";
import { AppShell } from "./AppShell";

// Unmounted first: the shell of a test that saved Spanish must not be there to answer the switch back.
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await i18n.changeLanguage("en");
});

async function mount(fake: FakeApi) {
  window.history.replaceState(null, "", "/agents");
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <AppShell>
            <h1>Page</h1>
          </AppShell>
        </Suspense>
      </Providers>
    </StrictMode>,
  );
}

test("a saved language other than the page's: the shell waits for its words, then paints in it, never in the other first", async () => {
  const fake = new FakeApi();
  fake.me.language = "es";
  const switchTo = i18n.changeLanguage.bind(i18n);
  let arrive: () => void = () => {};
  const words = new Promise<void>((resolve) => (arrive = resolve));
  vi.spyOn(i18n, "changeLanguage").mockImplementation(async (language) => {
    await words;
    return switchTo(language);
  });

  await mount(fake);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(screen.queryByRole("heading", { name: "Page" })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();

  await act(async () => arrive());
  const nav = await screen.findByRole("navigation", { name: "Principal" });
  expect(within(nav).getByRole("link", { name: "Agentes" })).toBeVisible();
  expect(i18n.language).toBe("es");
});

test("the saved language's words cannot be fetched: the shell draws in the language it has, whole", async () => {
  const fake = new FakeApi();
  fake.me.language = "es";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(i18n, "changeLanguage").mockRejectedValue(new Error("offline"));

  await mount(fake);
  const nav = await screen.findByRole("navigation", { name: "Main" });
  expect(within(nav).getByRole("link", { name: "Agents" })).toBeVisible();
});

test("a change of language is saved once its words are in", async () => {
  const fake = new FakeApi();
  await mount(fake);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: `${fake.me.name}, your account` }));
  await user.click(within(await screen.findByRole("menu")).getByRole("menuitemradio", { name: "Español" }));
  await screen.findByRole("navigation", { name: "Principal" });
  await vi.waitFor(() => expect(fake.me.language).toBe("es"));
});

test("a change of language whose words cannot be fetched says so, keeps the page as it was and saves nothing", async () => {
  const fake = new FakeApi();
  await mount(fake);
  vi.spyOn(i18n, "changeLanguage").mockRejectedValue(new Error("offline"));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: `${fake.me.name}, your account` }));
  await user.click(within(await screen.findByRole("menu")).getByRole("menuitemradio", { name: "Español" }));
  expect(await screen.findByText("Could not change the language. Check your connection and try again.")).toBeVisible();
  expect(i18n.language).toBe("en");
  expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(fake.me.language).toBe("en");
});
