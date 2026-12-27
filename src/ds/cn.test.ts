// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { cn } from "./cn";

test("the feedback durations override each other and the older durations", () => {
  expect(cn("duration-fast", "duration-loop-slow")).toBe("duration-loop-slow");
  expect(cn("duration-cue", "duration-draw")).toBe("duration-draw");
  expect(cn("duration-illustrate", "duration-loop")).toBe("duration-loop");
});

test("the feedback colours override each other and never drop a text size", () => {
  expect(cn("text-caption", "text-activity")).toBe("text-caption text-activity");
  expect(cn("text-fg-muted", "text-needs-you")).toBe("text-needs-you");
  expect(cn("bg-activity-bg", "bg-needs-you")).toBe("bg-needs-you");
  expect(cn("border-activity-border", "border-blocked-border")).toBe("border-blocked-border");
});

test("the fb-* classes of feedback.css pass through untouched", () => {
  expect(cn("fb-sweep-ring", "fb-ring-attention", "duration-cue")).toBe("fb-sweep-ring fb-ring-attention duration-cue");
});

test("the field text is a size: it keeps the text colour and gives way to a later size", () => {
  expect(cn("text-field", "text-fg")).toBe("text-field text-fg");
  expect(cn("text-field text-fg", "text-xs")).toBe("text-fg text-xs");
});
