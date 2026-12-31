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
import { navigate, usePath } from "./router";

afterEach(() => window.localStorage.clear());

/** A page whose heading is drawn only after its first read, as a lazy page or a page that reads first does. */
function SlowPage() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 50);
    return () => clearTimeout(id);
  }, []);
  return ready ? <h1>Slow page</h1> : <p>Loading</p>;
}

function Pages() {
  const at = usePath();
  if (at === "/slow") return <SlowPage />;
  if (at === "/no-heading") return <p>No heading here</p>;
  return <h1>{`Page ${at}`}</h1>;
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

test("the first load does not move the focus to the heading", async () => {
  await shell("/connections");
  expect(document.activeElement).toBe(document.body);
});

test("following a link in the drawer puts the focus on the new page's h1", async () => {
  await shell("/connections");
  const drawer = await screen.findByRole("complementary", { name: "Main navigation" });
  await userEvent.click(within(drawer).getByRole("link", { name: /agents/i }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Page /agents" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  // Focusable from code only: not a stop in the tab order.
  expect(heading).toHaveAttribute("tabindex", "-1");
});

test("the browser's back button does the same", async () => {
  await shell("/connections");
  act(() => navigate("/agents"));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Page /agents" })));
  act(() => window.history.back());
  const heading = await screen.findByRole("heading", { level: 1, name: "Page /connections" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

test("a page that draws its heading later gets the focus when it appears", async () => {
  await shell("/connections");
  act(() => navigate("/slow"));
  expect(screen.getByText("Loading")).toBeVisible();
  const heading = await screen.findByRole("heading", { level: 1, name: "Slow page" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
});

test("a focus the person moves into the page while it loads is left where it is", async () => {
  await shell("/connections");
  act(() => navigate("/slow"));
  const main = screen.getByRole("main");
  const stop = document.createElement("button");
  stop.textContent = "Elsewhere";
  main.append(stop);
  act(() => stop.focus());
  await screen.findByRole("heading", { level: 1, name: "Slow page" });
  await new Promise((r) => setTimeout(r, 50));
  expect(document.activeElement).toBe(stop);
});

test("a page with no heading leaves the focus on the page area, not on the body", async () => {
  await shell("/connections");
  act(() => navigate("/no-heading"));
  await screen.findByText("No heading here");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")), { timeout: 6_000 });
}, 10_000);
