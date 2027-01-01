// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

// How many test workers vitest starts and how long one test may run (oaf-ui#12).
//
// The 5 s default is spent waiting for a core, not testing, whenever the workers fill every core that
// is free. CI shares one host between several jobs, so it gets a fixed cap and a wide budget. A
// developer machine gets limits keyed on its own core count. Vitest already leaves one core free
// (cores - 1 workers); what this adds is the 15 s budget on machines of up to twice CI's worker count
// in cores, and a cap of CI's 4 workers on bigger ones. The cost: on 12 cores a run now uses 4
// workers where vitest's default used 11, so it is slower there. The budget stays at vitest's default
// on the biggest machines, so a slow test still shows up.

export type TestLimits = { maxWorkers?: number; testTimeout?: number };

export const WIDE_TIMEOUT_MS = 15_000;
export const MAX_WORKERS = 4;
// Up to this many cores the workers, the browser-like environments and whatever else runs on the
// machine compete for CPU, so the wide budget applies (no step right above CI's own worker count).
export const SMALL_BOX_CORES = MAX_WORKERS * 2;

export function testLimits(ci: boolean, cores: number): TestLimits {
  if (ci) return { maxWorkers: MAX_WORKERS, testTimeout: WIDE_TIMEOUT_MS };
  const workers = Math.min(MAX_WORKERS, Math.max(1, cores - 1));
  return cores <= SMALL_BOX_CORES ? { maxWorkers: workers, testTimeout: WIDE_TIMEOUT_MS } : { maxWorkers: workers };
}
