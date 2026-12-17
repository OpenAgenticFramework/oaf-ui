// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it } from "vitest";
import { attentionStep } from "./attention";

const ORDER = ["a", "b", "c", "d", "e"];

describe("attentionStep", () => {
  it("is the step that failed, before anything else", () => {
    expect(attentionStep(ORDER, { a: "done", b: "running", c: "waiting_for_person", d: "failed", e: "waiting" })).toBe("d");
  });

  it("is the step waiting for a person when none failed", () => {
    expect(attentionStep(ORDER, { a: "done", b: "running", c: "waiting_for_person" })).toBe("c");
  });

  it("is the step running when none failed or waits for a person", () => {
    expect(attentionStep(ORDER, { a: "done", b: "done", c: "running", d: "waiting" })).toBe("c");
  });

  it("is the last step finished when nothing else needs a look", () => {
    expect(attentionStep(ORDER, { a: "done", b: "done", c: "skipped", d: "waiting" })).toBe("b");
    expect(attentionStep(ORDER, { a: "done", b: "done", c: "done", d: "done", e: "done" })).toBe("e");
  });

  it("takes the earliest of several that tie on urgency", () => {
    expect(attentionStep(ORDER, { b: "failed", d: "failed" })).toBe("b");
    expect(attentionStep(ORDER, { c: "running", e: "running" })).toBe("c");
  });

  it("is null when no step started, there are no states, or the states name no step of the graph", () => {
    expect(attentionStep(ORDER, { a: "waiting", b: "waiting", c: "skipped" })).toBeNull();
    expect(attentionStep(ORDER, undefined)).toBeNull();
    expect(attentionStep(ORDER, {})).toBeNull();
    expect(attentionStep(ORDER, { elsewhere: "failed" })).toBeNull();
    expect(attentionStep([], { a: "failed" })).toBeNull();
  });
});
