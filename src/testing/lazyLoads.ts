// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The lazy screens a test has asked for and that are still loading.
 *
 * A screen's first render asks for its lazy modules, and under test each one is transformed on
 * demand. On a quiet machine that is a few milliseconds; on a loaded runner it is most of the one
 * second a `waitFor` or `findBy` gives, so the first assertion after a render failed on a screen
 * that was only slow to load. `lazyRoute` is wrapped in `test-setup.ts` to record every load here,
 * and the render helper in `screens/harness.tsx` waits for them (`settleScreen`): the module
 * being there is a state to wait for, not a time to guess.
 */
import { vi } from "vitest";

const pending = new Set<Promise<unknown>>();

/** Records `load` as pending until it settles, and answers it unchanged. */
export function trackLoad<T>(load: Promise<T>): Promise<T> {
  pending.add(load);
  const done = () => pending.delete(load);
  load.then(done, done);
  return load;
}

/** The loads that are pending now. */
export function takePending(): Promise<unknown>[] {
  return [...pending];
}

/**
 * Waits for the loads pending now, and for the ones their screens ask for in turn, with a turn of the
 * event loop after each so the screen renders what arrived. A load that failed is settled too: the
 * screen shows its error state, which is what the test then reads.
 *
 * Outside `act`, as Testing Library's own waits run: a screen that polls renders every few
 * milliseconds, and `act` would not return while it does. React is told it is not in a test
 * meanwhile, so what it renders is not reported as an update outside `act`.
 */
export async function settleLazyLoads(): Promise<void> {
  if (pending.size === 0) return;
  await outsideAct(async () => {
    for (let loading = takePending(); loading.length > 0; loading = takePending()) {
      await Promise.allSettled(loading);
      await turn();
    }
  });
}

/** Runs `work` with React told it is not in a test, as Testing Library's own waits do. */
export async function outsideAct(work: () => Promise<void>): Promise<void> {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const before = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await work();
  } finally {
    globals.IS_REACT_ACT_ENVIRONMENT = before;
  }
}

/** One turn of the event loop. Under fake timers a timeout never fires, so there is none to wait for. */
export function turn(): Promise<void> {
  return vi.isFakeTimers() ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, 0));
}
