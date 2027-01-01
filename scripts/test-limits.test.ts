// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { availableParallelism } from "node:os";
import { describe, expect, test } from "vitest";
import config from "../vite.config";
import { testLimits } from "./test-limits";

describe("test limits (oaf-ui#12)", () => {
  test("CI keeps its fixed cap and wide budget whatever the core count", () => {
    for (const cores of [1, 4, 12, 64]) {
      expect(testLimits(true, cores)).toEqual({ maxWorkers: 4, testTimeout: 15_000 });
    }
  });

  test("a four-core machine without CI gets the wide budget and leaves one core free", () => {
    expect(testLimits(false, 4)).toEqual({ maxWorkers: 3, testTimeout: 15_000 });
  });

  test("a one or two core machine still runs, on one worker at least", () => {
    expect(testLimits(false, 1)).toEqual({ maxWorkers: 1, testTimeout: 15_000 });
    expect(testLimits(false, 2)).toEqual({ maxWorkers: 1, testTimeout: 15_000 });
  });

  test("five to eight cores keep the wide budget: no step just above a four-core box", () => {
    expect(testLimits(false, 5)).toEqual({ maxWorkers: 4, testTimeout: 15_000 });
    expect(testLimits(false, 8)).toEqual({ maxWorkers: 4, testTimeout: 15_000 });
  });

  test("a bigger machine is capped at CI's workers and keeps vitest's default budget", () => {
    expect(testLimits(false, 9)).toEqual({ maxWorkers: 4 });
    expect(testLimits(false, 64)).toEqual({ maxWorkers: 4 });
  });

  test("vite.config.ts takes its limits from testLimits and the real core count", () => {
    const expected = testLimits(Boolean(process.env.CI), availableParallelism());
    expect(config.test?.maxWorkers).toBe(expected.maxWorkers);
    expect(config.test?.testTimeout).toBe(expected.testTimeout);
  });
});
