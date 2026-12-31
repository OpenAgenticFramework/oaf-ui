// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * After a route change the focus is on the new page's h1 (oaf-ui#95, WCAG 2.4.3): a keyboard user starts the page
 * from its top and a screen reader announces its title. The first load keeps the browser's own start.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Suspense, useEffect, useState } from "react";
import { afterEach, expect, test } from "vitest";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { SessionHolder } from "../api/session";
import { AppShell } from "./AppShell";
import { Link, navigate, redirect, usePath } from "./router";

const WIDE = window.innerWidth;

afterEach(() => {
  lagging = false;
  Object.defineProperty(window, "innerWidth", { configurable: true, value: WIDE });
  window.localStorage.clear();
});

/** A page whose heading is drawn only after its first read, as a lazy page or a page that reads first does. */
function SlowPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(id);
  }, []);
  return ready ? <h1>Slow page</h1> : <p>Loading</p>;
}

let lagging = false;

/**
 * Every route has its own page, except `/section/*`, which is one page with its sections as links (one heading
 * that stays). With `lagging`, the page a route change brings is drawn 40 ms after the address changes and the
 * previous one stays on screen until then, as React keeps it on a history traversal and a lazy page keeps it
 * while its code loads.
 */
function Pages() {
  const at = usePath();
  const lag = lagging;
  const [shown, setShown] = useState(at);
  useEffect(() => {
    if (!lag) return;
    const id = setTimeout(() => setShown(at), 40);
    return () => clearTimeout(id);
  }, [at, lag]);
  const route = lag ? shown : at;
  if (route === "/slow") return <SlowPage />;
  if (route === "/no-heading") return <p>No heading here</p>;
  if (route.startsWith("/section/")) {
    const section = route.slice("/section/".length);
    return (
      <>
        <h1>Sections</h1>
        <nav aria-label="Sections">
          <Link href="/section/a" aria-current={section === "a" ? "page" : undefined}>
            Section A
          </Link>
          <Link href="/section/b" aria-current={section === "b" ? "page" : undefined}>
            Section B
          </Link>
        </nav>
        <button key={section}>{`Inside ${section}`}</button>
      </>
    );
  }
  return <h1 key={route}>{`Page ${route}`}</h1>;
}

async function shell(path: string) {
  const fake = new FakeApi();
  window.history.replaceState(null, "", path);
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <AppShell>
            <Pages />
          </AppShell>
        </Suspense>
      </Providers>
    </StrictMode>,
  );
  await screen.findByRole("heading", { level: 1 });
}

/** The person has used the page: a key pressed, as before any link followed or button pressed. */
function use() {
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" })));
}

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });

test("the first load does not move the focus to the heading", async () => {
  await shell("/connections");
  expect(document.activeElement).toBe(document.body);
});

test("a redirect a page makes as it opens is not a route change the person made", async () => {
  await shell("/connections");
  act(() => redirect("/agents"));
  await heading("Page /agents");
  await new Promise((r) => setTimeout(r, 50));
  expect(document.activeElement).toBe(document.body);
});

test("following a link in the drawer puts the focus on the new page's h1", async () => {
  await shell("/connections");
  const drawer = await screen.findByRole("complementary", { name: "Main navigation" });
  await userEvent.click(within(drawer).getByRole("link", { name: /agents/i }));
  const h1 = await heading("Page /agents");
  await waitFor(() => expect(document.activeElement).toBe(h1));
  // Focusable from code only: not a stop in the tab order.
  expect(h1).toHaveAttribute("tabindex", "-1");
});

test("a page that draws its heading later gets the focus when it appears", async () => {
  await shell("/connections");
  use();
  act(() => navigate("/slow"));
  expect(screen.getByText("Loading")).toBeVisible();
  const h1 = await heading("Slow page");
  await waitFor(() => expect(document.activeElement).toBe(h1));
});

test("while the previous page is still shown, the focus waits for the new page's heading and does not settle on the old one", async () => {
  lagging = true;
  await shell("/connections");
  use();
  act(() => navigate("/agents"));
  // The address has changed and the old page is still there: its heading is not where the focus goes.
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Page /connections");
  expect(document.activeElement).not.toBe(screen.getByRole("heading", { level: 1 }));
  const h1 = await heading("Page /agents");
  await waitFor(() => expect(document.activeElement).toBe(h1));
});

test("Back and Forward do the same, with the old page shown until the new one is ready", async () => {
  lagging = true;
  await shell("/connections");
  use();
  act(() => navigate("/agents"));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Page /agents" })));
  act(() => window.history.back());
  const back = await heading("Page /connections");
  await waitFor(() => expect(document.activeElement).toBe(back));
  // Still there a moment later: not lost to the body when the old page went.
  await new Promise((r) => setTimeout(r, 100));
  expect(document.activeElement).toBe(back);
  act(() => window.history.forward());
  const forward = await heading("Page /agents");
  await waitFor(() => expect(document.activeElement).toBe(forward));
  await new Promise((r) => setTimeout(r, 100));
  expect(document.activeElement).toBe(forward);
});

test("the sections of one page keep the focus on the link the person used", async () => {
  await shell("/section/a");
  const link = within(screen.getByRole("navigation", { name: "Sections" })).getByRole("link", { name: "Section B" });
  await userEvent.click(link);
  expect(window.location.pathname).toBe("/section/b");
  await new Promise((r) => setTimeout(r, 5_200));
  expect(document.activeElement).toBe(link);
}, 10_000);

test("Back and Forward between the sections of one page land on the link of the open section when the control that had the focus goes", async () => {
  await shell("/section/a");
  const user = userEvent.setup();
  const nav = screen.getByRole("navigation", { name: "Sections" });
  await user.click(within(nav).getByRole("link", { name: "Section B" }));
  act(() => screen.getByRole("button", { name: "Inside b" }).focus());
  act(() => window.history.back());
  const a = within(nav).getByRole("link", { name: "Section A" });
  await waitFor(() => expect(a).toHaveAttribute("aria-current", "page"));
  await waitFor(() => expect(document.activeElement).toBe(a));
  act(() => screen.getByRole("button", { name: "Inside a" }).focus());
  act(() => window.history.forward());
  const b = within(nav).getByRole("link", { name: "Section B" });
  await waitFor(() => expect(document.activeElement).toBe(b));
});

test("a focus the person moves into the page while it loads is left where it is", async () => {
  await shell("/connections");
  use();
  act(() => navigate("/slow"));
  const stop = document.createElement("button");
  stop.textContent = "Elsewhere";
  screen.getByRole("main").append(stop);
  act(() => stop.focus());
  await heading("Slow page");
  await new Promise((r) => setTimeout(r, 50));
  expect(document.activeElement).toBe(stop);
});

test("a key pressed while the page loads ends the wait", async () => {
  await shell("/connections");
  use();
  act(() => navigate("/slow"));
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" })));
  await heading("Slow page");
  await new Promise((r) => setTimeout(r, 50));
  expect(document.activeElement).toBe(document.body);
});

test("a page with no heading leaves the focus on the page area, not on the body", async () => {
  await shell("/connections");
  use();
  act(() => navigate("/no-heading"));
  await screen.findByText("No heading here");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")), { timeout: 6_000 });
}, 10_000);

test("below 1024 px a link in the drawer closes it and the new page's heading has the focus, not the menu button", async () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
  await shell("/connections");
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open menu" }));
  const dialog = await screen.findByRole("dialog", { name: "Main navigation" });
  await user.click(within(dialog).getByRole("link", { name: "Runs" }));
  const h1 = await heading("Page /runs");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(h1));
});

test("below 1024 px Back with the drawer open closes it onto the page's heading, not the menu button", async () => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 800 });
  await shell("/connections");
  use();
  act(() => navigate("/agents"));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open menu" }));
  await screen.findByRole("dialog", { name: "Main navigation" });
  act(() => window.history.back());
  const h1 = await heading("Page /connections");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(h1));
  await new Promise((r) => setTimeout(r, 100));
  expect(document.activeElement).toBe(h1);
});

test("the account menu's Account item leaves the focus on the new page's heading, not on the menu button", async () => {
  await shell("/connections");
  const user = userEvent.setup();
  const drawer = await screen.findByRole("complementary", { name: "Main navigation" });
  await user.click(within(drawer).getByRole("button", { name: /your account/i }));
  await user.click(await screen.findByRole("menuitem", { name: "Your account" }));
  const h1 = await heading("Page /account");
  await waitFor(() => expect(document.activeElement).toBe(h1));
  await new Promise((r) => setTimeout(r, 100));
  expect(document.activeElement).toBe(h1);
});
