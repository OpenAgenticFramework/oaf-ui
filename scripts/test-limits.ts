// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

// How many test workers vitest starts and how long one test may run (oaf-ui#12).
//
// The 5 s default is spent waiting for a core, not testing, whenever the workers outnumber the cores
// that are really free. CI shares one host between several jobs, so it gets a fixed cap and a wide
// budget. A developer machine gets the same kind of limits keyed on its own core count: one core stays
// free for the system, never more workers than CI runs, and on a box of four cores or fewer the
// wide budget applies too. A bigger machine keeps vitest's default budget, so a slow test still shows
// up there.

export type TestLimits = { maxWorkers?: number; testTimeout?: number };

export const WIDE_TIMEOUT_MS = 15_000;
export const MAX_WORKERS = 4;
// Up to this many cores a run is short of CPU even with a worker cap, so the wide budget applies.
export const SMALL_BOX_CORES = 4;

export function testLimits(ci: boolean, cores: number): TestLimits {
  if (ci) return { maxWorkers: MAX_WORKERS, testTimeout: WIDE_TIMEOUT_MS };
  const workers = Math.min(MAX_WORKERS, Math.max(1, cores - 1));
  return cores <= SMALL_BOX_CORES ? { maxWorkers: workers, testTimeout: WIDE_TIMEOUT_MS } : { maxWorkers: workers };
}
