// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A test of the quiet while after which the agent page gives its lock back, without the real clock
 * deciding when typing is over. The page is shown with a quiet while no test will wait for, the test
 * types and waits for the save, and only then `setIdle` shortens it: the page starts counting from
 * there, with nothing left to save, and the release is the next thing to happen. With a short quiet
 * while from the start, a runner slow enough to leave a pause longer than it between two steps of
 * typing released the lock in the middle of the change (the head said "Not saved: someone else is
 * editing" with nobody else there).
 */
import { act } from "@testing-library/react";
import { useState, type ReactNode } from "react";

/** Long enough that a test never waits for it. */
export const NEVER_IDLE_MS = 3_600_000;

export function controlledLockIdle(page: (lockIdleMs: number) => ReactNode): { ui: () => ReactNode; setIdle(ms: number): void } {
  let set: (ms: number) => void = () => {};
  function Controlled() {
    const [ms, setMs] = useState(NEVER_IDLE_MS);
    set = setMs;
    return <>{page(ms)}</>;
  }
  return { ui: () => <Controlled />, setIdle: (ms) => act(() => set(ms)) };
}
