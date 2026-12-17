// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, test } from "vitest";
import { newFollow, openedOn, personMoved, shouldReveal, startRun } from "./follow";

describe("following a run", () => {
  test("the first step of a run is brought into view, the same step again is not", () => {
    const f = newFollow();
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
    expect(shouldReveal(f, "s1")).toBe(false);
    expect(shouldReveal(f, "s2")).toBe(true);
  });

  test("once the person moved the view, the run's later steps leave it alone", () => {
    const f = newFollow();
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
    personMoved(f, true);
    expect(shouldReveal(f, "s2")).toBe(false);
    expect(shouldReveal(f, "s3")).toBe(false);
  });

  test("a new run follows again, even when the person moved the view during the last one", () => {
    const f = newFollow();
    startRun(f, "run-a");
    personMoved(f, true);
    expect(shouldReveal(f, "s1")).toBe(false);
    startRun(f, "run-b");
    expect(f.moved).toBe(false);
    // The new run's step is brought in even when it is the step the last run was on.
    expect(shouldReveal(f, "s1")).toBe(true);
  });

  test("a move made while editing, with no run shown, counts for no run", () => {
    const f = newFollow();
    personMoved(f, false);
    personMoved(f, false);
    startRun(f, undefined);
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
    expect(f.moved).toBe(false);
  });

  test("a pan made before the first run was shown does not stop it, even if it was recorded", () => {
    const f = newFollow();
    f.moved = true;
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
  });

  test("putting the run away and bringing the same run back keeps what the person did", () => {
    const f = newFollow();
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
    personMoved(f, true);
    // The Edit tab: no run shown, the step is null; then the same run again.
    startRun(f, undefined);
    expect(shouldReveal(f, null)).toBe(false);
    startRun(f, "run-a");
    expect(f.moved).toBe(true);
    expect(shouldReveal(f, "s1")).toBe(false);
  });

  test("leaving a run and coming back to the same step does not move the view again", () => {
    const f = newFollow();
    startRun(f, "run-a");
    expect(shouldReveal(f, "s1")).toBe(true);
    expect(shouldReveal(f, null)).toBe(false);
    expect(shouldReveal(f, "s1")).toBe(false);
  });

  test("a run that has not started a step yet brings its first step in when it does", () => {
    const f = newFollow();
    startRun(f, "run-a");
    expect(shouldReveal(f, null)).toBe(false);
    expect(shouldReveal(f, "s1")).toBe(true);
  });

  test("a run seen again after another one is a new run", () => {
    const f = newFollow();
    startRun(f, "run-a");
    personMoved(f, true);
    startRun(f, "run-b");
    startRun(f, "run-a");
    expect(f.moved).toBe(false);
  });
});

test("a canvas that opened on a step does not move to it again", () => {
  const f = newFollow();
  startRun(f, "run-a");
  openedOn(f, "s1");
  expect(shouldReveal(f, "s1")).toBe(false);
  expect(shouldReveal(f, "s2")).toBe(true);
});
