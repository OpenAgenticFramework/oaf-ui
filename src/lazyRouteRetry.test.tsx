// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A route chunk that failed to load is loaded again on Try again: `React.lazy` keeps a rejected import
 * for good, so `lazyRoute` starts a fresh one after a failure.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ReadErrorBoundary } from "./ds/patterns/ErrorBoundary";
import { lazyRoute, RELOAD_KEY } from "./lazyRoute";

afterEach(() => vi.restoreAllMocks());

test("a route chunk that failed offline loads on Try again, once the network is back", async () => {
  // Offline, a failed import is shown in the app rather than reloading the page (see lazyRoute.ts).
  const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const load = vi
    .fn<() => Promise<{ default: () => React.JSX.Element }>>()
    .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module: /assets/Agents-1.js"))
    .mockResolvedValue({ default: () => <h1>Agents</h1> });
  const Screen = lazyRoute(load);
  render(
    <ReadErrorBoundary inPage>
      <Suspense fallback={null}>
        <Screen />
      </Suspense>
    </ReadErrorBoundary>,
  );
  const again = await screen.findByRole("button", { name: "Try again" });
  onLine.mockReturnValue(true);
  await userEvent.click(again);
  expect(await screen.findByRole("heading", { level: 1, name: "Agents" })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
});

test("online before the service is reachable: the fresh import fails, the page is not reloaded and the error stays in the app", async () => {
  window.sessionStorage.clear();
  const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
  const notImplemented = vi.spyOn(console, "error").mockImplementation(() => {});
  const chunkFailed = () => new TypeError("Failed to fetch dynamically imported module: /assets/Roles-1.js");
  const load = vi
    .fn<() => Promise<{ default: () => React.JSX.Element }>>()
    .mockRejectedValueOnce(chunkFailed())
    .mockRejectedValueOnce(chunkFailed())
    .mockResolvedValue({ default: () => <h1>Roles</h1> });
  const Screen = lazyRoute(load);
  render(
    <ReadErrorBoundary inPage>
      <Suspense fallback={null}>
        <Screen />
      </Suspense>
    </ReadErrorBoundary>,
  );
  await screen.findByRole("button", { name: "Try again" });
  // The browser says online (Wi-Fi up), but the service cannot be reached yet: the fresh import fails too.
  onLine.mockReturnValue(true);
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
  expect(notImplemented.mock.calls.flat().join(" ")).not.toMatch(/navigation/i);
  // The person tries again once the service is there: the screen loads.
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Roles" })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(3);
  expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
});
