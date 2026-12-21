// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { asErrorBody, NetworkUnreachableError, uiError } from "./errors";

afterEach(() => vi.restoreAllMocks());

const codeOf = (thrown: unknown) => asErrorBody(thrown).error.code;

test("the API's own refusal and a transport failure keep their shapes", () => {
  const refusal = uiError("ui.session_expired");
  expect(asErrorBody(refusal)).toBe(refusal);
  expect(codeOf(new NetworkUnreachableError())).toBe("ui.network_unreachable");
});

test("a bare TypeError while the browser is offline is a network failure (the offline variant)", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  expect(codeOf(new TypeError("Failed to fetch"))).toBe("ui.network_unreachable");
});

test("a bare TypeError while online is still unforeseen, not dressed up as a network failure", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  expect(codeOf(new TypeError("x is undefined"))).toBe("ui.unknown_error_key");
  expect(codeOf(new Error("boom"))).toBe("ui.unknown_error_key");
});
