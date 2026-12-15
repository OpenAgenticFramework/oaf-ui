// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The shell without a top bar (redesign slice C2): the navigation drawer is the shell. Docked from
 * 1024 px on ordinary pages (full or rail), an overlay opened by the floating menu button below that,
 * and on immersive routes an overlay opened by the left "Menu" ribbon. jsdom's viewport is 1024 px wide
 * (`test-setup.ts` answers width queries for it); a test narrows it with `viewport`.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Suspense } from "react";
import { afterEach, expect, test } from "vitest";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { SessionHolder } from "../api/session";
import { AppShell } from "./AppShell";
import { isImmersive } from "./nav";

const WIDE = window.innerWidth;

function viewport(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

afterEach(() => {
  viewport(WIDE);
  window.localStorage.clear();
});

async function shell(fake: FakeApi, path: string) {
  window.history.replaceState(null, "", path);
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
  await screen.findByRole("heading", { level: 1, name: "Page" });
}

test("there is no top bar: the drawer is docked on an ordinary wide page and holds what the bar held", async () => {
  await shell(new FakeApi(), "/agents");
  expect(screen.queryByRole("banner")).toBeNull();
  const drawer = await screen.findByRole("complementary", { name: "Main navigation" });
  // The brand, the workspace switcher, the main navigation, New agent and the account are all in it.
  expect(within(drawer).getByRole("link", { name: "OpenAgenticFramework" })).toHaveAttribute("href", "/");
  expect(within(drawer).getByRole("combobox", { name: "Workspace" })).toBeVisible();
  expect(within(drawer).getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(within(drawer).getByRole("button", { name: "New agent" })).toBeVisible();
  expect(within(drawer).getByRole("button", { name: /your account$/ })).toBeVisible();
  // Docked: no menu button and no ribbon.
  expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
  // The skip link and the one main landmark are kept.
  expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  expect(screen.getByRole("main")).toHaveAttribute("id", "main");
});

test("the account menu holds the account page, theme, language and both sign-outs", async () => {
  const fake = new FakeApi();
  await shell(fake, "/agents");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: `${fake.me.name}, your account` }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getByRole("menuitem", { name: "Your account" })).toBeVisible();
  expect(within(menu).getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(["Light", "Dark", "Follow the system", "English", "Español"]);
  expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  expect(within(menu).getByRole("menuitem", { name: "Sign out everywhere" })).toBeVisible();

  await user.click(within(menu).getByRole("menuitem", { name: "Your account" }));
  expect(window.location.pathname).toBe("/account");
});

test("the collapse toggle turns the drawer into the rail and the choice is kept", async () => {
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  const collapse = screen.getByRole("button", { name: "Collapse navigation" });
  expect(collapse).toHaveAttribute("aria-expanded", "true");
  await user.click(collapse);
  const expand = screen.getByRole("button", { name: "Expand navigation" });
  expect(expand).toHaveAttribute("aria-expanded", "false");
  expect(window.localStorage.getItem("oaf.shell")).toBe("rail");
  // On the rail every entry keeps its label as its accessible name.
  const nav = screen.getByRole("navigation", { name: "Main" });
  expect(within(nav).getByRole("link", { name: "Agents" })).toBeVisible();
  // One "+" for New agent and New workflow on the rail (oaf-ui#128), not two identical ones.
  expect(screen.getByRole("button", { name: "New agent or workflow" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
  await user.click(expand);
  // The expanded drawer keeps its two rows.
  expect(screen.getByRole("button", { name: "New agent" })).toBeVisible();
  expect(screen.getByRole("button", { name: "New workflow" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New agent or workflow" })).toBeNull();
  expect(window.localStorage.getItem("oaf.shell")).toBe("expanded");
});

test("below 1024 px the floating menu button opens the drawer as a dialog, and a link closes it", async () => {
  viewport(800);
  await shell(new FakeApi(), "/agents");
  const user = userEvent.setup();
  expect(screen.queryByRole("complementary", { name: "Main navigation" })).toBeNull();
  const open = screen.getByRole("button", { name: "Open menu" });
  expect(open).toHaveAttribute("aria-expanded", "false");
  await user.click(open);
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("button", { name: "Close menu" })).toHaveFocus();
  expect(within(dialog).getByRole("combobox", { name: "Workspace" })).toBeVisible();

  await user.click(within(dialog).getByRole("link", { name: "Runs" }));
  expect(window.location.pathname).toBe("/runs");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // Focus goes back to the button that opened it.
  await waitFor(() => expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus());
});

test("an immersive route has no docked drawer at any width, only the left Menu ribbon", async () => {
  await shell(new FakeApi(), "/workflows/wf_1");
  const user = userEvent.setup();
  expect(screen.queryByRole("complementary", { name: "Main navigation" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
  const ribbon = screen.getByRole("button", { name: "Menu" });
  expect(ribbon).toHaveAttribute("data-side", "left");
  await user.click(ribbon);
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  expect(within(dialog).getByRole("link", { name: "Workflows" })).toHaveAttribute("aria-current", "page");
  // No rail toggle in an overlay.
  expect(within(dialog).queryByRole("button", { name: "Collapse navigation" })).toBeNull();
});

test("the New agent entry in the drawer opens the create dialog over the current page", async () => {
  await shell(new FakeApi(), "/runs");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "New agent" }));
  expect(await screen.findByRole("dialog", { name: "New agent" })).toBeVisible();
  expect(window.location.pathname).toBe("/runs");
});

test("under New agent, New workflow opens its own create dialog over the current page (oaf-ui#121)", async () => {
  await shell(new FakeApi(), "/runs");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "New workflow" }));
  expect(await screen.findByRole("dialog", { name: "New workflow" })).toBeVisible();
  expect(window.location.pathname).toBe("/runs");
});

test("on the rail the one + opens a menu, by keyboard too, whose choice opens its dialog and gives focus back (oaf-ui#128)", async () => {
  window.localStorage.setItem("oaf.shell", "rail");
  await shell(new FakeApi(), "/runs");
  const user = userEvent.setup();
  const plus = screen.getByRole("button", { name: "New agent or workflow" });
  expect(plus).toHaveAttribute("aria-haspopup", "menu");
  expect(plus).toHaveAttribute("aria-expanded", "false");

  // Enter opens the menu on its first item; the arrows move; Esc closes it and focus is back on the +.
  plus.focus();
  await user.keyboard("{Enter}");
  const menu = await screen.findByRole("menu");
  expect(plus).toHaveAttribute("aria-expanded", "true");
  expect(plus).toHaveAttribute("aria-controls", menu.id);
  expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["New agent", "New workflow"]);
  await waitFor(() => expect(within(menu).getByRole("menuitem", { name: "New agent" })).toHaveFocus());
  await user.keyboard("{ArrowDown}");
  expect(within(menu).getByRole("menuitem", { name: "New workflow" })).toHaveFocus();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(plus).toHaveFocus();

  // A choice opens its dialog over the page; closing it gives focus back to the +.
  await user.keyboard("{Enter}");
  await screen.findByRole("menu");
  await user.keyboard("{ArrowDown}{Enter}");
  const dialog = await screen.findByRole("dialog", { name: "New workflow" });
  expect(dialog).toBeVisible();
  expect(window.location.pathname).toBe("/runs");
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(plus).toHaveFocus());

  await user.click(plus);
  await user.click(await screen.findByRole("menuitem", { name: "New agent" }));
  expect(await screen.findByRole("dialog", { name: "New agent" })).toBeVisible();
});

test("New agent is not offered in the drawer to a role that may not create one", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  await shell(fake, "/runs");
  await screen.findByRole("navigation", { name: "Main" });
  expect(screen.queryByRole("button", { name: "New agent" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New workflow" })).toBeNull();
});

test("immersive routes are the canvas pages and split views, not the pages beside them", () => {
  expect(isImmersive("/workflows/wf_1")).toBe(true);
  expect(isImmersive("/agents/agt_1")).toBe(true);
  expect(isImmersive("/workflows/build/conv_1")).toBe(true);
  expect(isImmersive("/agents/build/conv_1")).toBe(true);
  for (const path of ["/", "/agents", "/agents/new", "/agents/export", "/agents/import", "/agents/export/agt_1", "/agents/build", "/workflows", "/workflows/build", "/workflows/export", "/workflows/import", "/workflows/export/wf_1", "/runs/run_1"])
    expect(isImmersive(path), path).toBe(false);
});
