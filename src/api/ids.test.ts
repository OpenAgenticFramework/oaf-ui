// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { newId, workspaceId } from "./ids";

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

/** The two shapes oaf-api gives a workspace id: the operator directory's `str(uuid)` and the kernel's `ten_<hex>`. */
const DIRECTORY = "0193f1a0-5c2b-7e4d-8a9b-1c2d3e4f5a62";
const PREFIXED = "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62";

test("workspaceId turns the directory's dashed UUID into the prefixed id", () => {
  expect(workspaceId(DIRECTORY)).toBe(PREFIXED);
});

test("workspaceId takes a UUID without dashes, and upper-case hex, as the same id", () => {
  expect(workspaceId("0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).toBe(PREFIXED);
  expect(workspaceId(DIRECTORY.toUpperCase())).toBe(PREFIXED);
});

test("workspaceId returns a prefixed id unchanged", () => {
  expect(workspaceId(PREFIXED)).toBe(PREFIXED);
});

test("workspaceId refuses anything else", () => {
  for (const bad of ["", "ten_1", "ten_0193F1A05C2B7E4D8A9B1C2D3E4F5A62", "usr_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", "0193f1a0-5c2b-7e4d-8a9b", `${DIRECTORY}0`, "0193f1a05c2b-7e4d-8a9b-1c2d-3e4f5a62", ` ${DIRECTORY}`])
    expect(workspaceId(bad), bad).toBeNull();
});
