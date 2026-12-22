// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A route chunk that failed to load is loaded again on Try again: `React.lazy` keeps a rejected import
 * for good, so `lazyRoute` starts a fresh one after a failure.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Suspense } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { ReadErrorBoundary } from "./ds/patterns/ErrorBoundary";
import { lazyRoute } from "./lazyRoute";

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
