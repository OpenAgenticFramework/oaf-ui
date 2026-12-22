// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Screens with a read error boundary of their own (Home's assistant, the trust policy's roots) are drawn
 * inside the shell's page area, which is already the `main` landmark: their error must not be a second one.
 */
import { act, render, screen, within } from "@testing-library/react";
import { StrictMode, Suspense } from "react";
import { afterEach, expect, test } from "vitest";
import { Providers } from "../App";
import { FakeApi } from "../api/fake";
import { resetNetworkStatus } from "../api/networkStatus";
import { useMyActions } from "../api/react";
import { SessionHolder } from "../api/session";
import Home from "../screens/home/Home";
import TrustPolicy from "../screens/operator/TrustPolicy";
import { AppShell } from "./AppShell";
import { navigate, usePath } from "./router";

afterEach(() => resetNetworkStatus());

function ReadsRoles() {
  const actions = useMyActions();
  return <h1>Roles read: {actions.size}</h1>;
}

/** The shell, first on a page that reads the role's actions; then the network goes and `path` is opened. */
async function openOffline(path: string) {
  const fake = new FakeApi();
  window.history.replaceState(null, "", "/agents");
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  function Pages() {
    const at = usePath();
    if (at === "/") return <Home />;
    if (at === "/operator/trust") return <TrustPolicy />;
    return <ReadsRoles />;
  }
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
  await screen.findByRole("heading", { level: 1, name: /^Roles read: / });
  fake.setNetworkDown(true);
  act(() => navigate(path));
  const main = screen.getByRole("main");
  await within(main).findByRole("button", { name: "Try again" }, { timeout: 5_000 });
  return main;
}

test.each([
  ["Home's assistant", "/"],
  ["the trust policy's roots", "/operator/trust"],
])("%s: a failed read is drawn inside the page area, with one main landmark", async (_, path) => {
  const main = await openOffline(path);
  expect(within(main).getByRole("heading", { level: 1 })).toBeVisible();
  expect(screen.getAllByRole("main")).toEqual([main]);
  expect(within(main).getByTestId("page-read-error")).toBeInTheDocument();
});
