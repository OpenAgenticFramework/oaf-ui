// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Where the setup link's token is, and is not, around the page's own reload. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forgetSetupToken, keepSetupTokenForReload, takeSetupToken } from "./setup";

const stored = () => JSON.stringify([{ ...window.sessionStorage }, { ...window.localStorage }]);
/** A reload: memory is gone, storage and the address stay. */
const reload = () => forgetSetupToken();

beforeEach(() => {
  forgetSetupToken();
  window.history.replaceState(null, "", "/setup#stp_one");
});
afterEach(() => vi.restoreAllMocks());

test("reading the link stores nothing, and a reload nobody prepared for has no token", () => {
  expect(takeSetupToken()).toBe("stp_one");
  expect(window.location.href).not.toContain("stp_one");
  expect(stored()).not.toContain("stp_one");
  reload();
  expect(takeSetupToken()).toBeNull();
});

test("a token kept for the reload is read once and removed as it is read", () => {
  takeSetupToken();
  keepSetupTokenForReload();
  expect(window.location.href).not.toContain("stp_one");
  expect(window.localStorage).toHaveLength(0);
  reload();
  expect(takeSetupToken()).toBe("stp_one");
  expect(stored()).not.toContain("stp_one");
  reload();
  expect(takeSetupToken()).toBeNull();
});

test("a new link in the address wins over a kept token, which is removed", () => {
  takeSetupToken();
  keepSetupTokenForReload();
  reload();
  window.history.replaceState(null, "", "/setup#stp_two");
  expect(takeSetupToken()).toBe("stp_two");
  expect(stored()).not.toContain("stp_one");
});

test("with storage blocked the link in the address is still read", () => {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  expect(takeSetupToken()).toBe("stp_one");
});
