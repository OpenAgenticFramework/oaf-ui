// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { newId } from "./ids";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

/**
 * What a browser hands a page on a plain-HTTP address that is not `localhost` (oaf-ui#110):
 * `getRandomValues` is there, `randomUUID` and `subtle` are not.
 */
function insecureCrypto() {
  const real = globalThis.crypto;
  vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
  expect(globalThis.crypto.randomUUID).toBeUndefined();
}

test("newId is a version 4 UUID", () => {
  expect(newId()).toMatch(V4);
});

test("newId works where the page is not a secure context", () => {
  insecureCrypto();
  expect(newId()).toMatch(V4);
});

test("newId does not repeat", () => {
  insecureCrypto();
  const seen = new Set(Array.from({ length: 2000 }, () => newId()));
  expect(seen.size).toBe(2000);
});

test("newId takes its randomness from getRandomValues, not Math.random", () => {
  const real = globalThis.crypto;
  const getRandomValues = vi.fn(real.getRandomValues.bind(real));
  vi.stubGlobal("crypto", { getRandomValues });
  const random = vi.spyOn(Math, "random");
  newId();
  expect(getRandomValues).toHaveBeenCalledTimes(1);
  expect(random).not.toHaveBeenCalled();
});
