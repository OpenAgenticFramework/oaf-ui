// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { beforeEach, expect, test } from "vitest";
import { forgetReturnPath, rememberReturnPath, RETURN_KEY, returnPath } from "./returnTo";

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("a deep link is kept for the trip to a provider, with its query", () => {
  window.history.replaceState(null, "", "/agents?new=1#ignored");
  rememberReturnPath();
  expect(returnPath()).toBe("/agents?new=1");
  forgetReturnPath();
  expect(returnPath()).toBe("/");
});

test("a signed-out screen is not a destination: the trip goes home, and an older entry is dropped", () => {
  sessionStorage.setItem(RETURN_KEY, "/runs");
  for (const path of ["/sign-in", "/sign-up", "/reset-password", "/auth/invitation", "/auth/callback"]) {
    window.history.replaceState(null, "", path);
    rememberReturnPath();
    expect(sessionStorage.getItem(RETURN_KEY)).toBeNull();
    expect(returnPath()).toBe("/");
  }
});

test("only a path on this origin is ever returned to", () => {
  for (const kept of ["https://evil.example/x", "//evil.example/x", "agents", "/sign-in?x=1"]) {
    sessionStorage.setItem(RETURN_KEY, kept);
    expect(returnPath()).toBe("/");
  }
});
