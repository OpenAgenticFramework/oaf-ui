// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { MASK, MAX_PAYLOAD_CHARS, isSecretName, masked, payloadText } from "./payload";

test("credential-named fields are masked at any depth; other fields are kept", () => {
  const value = { main: [{ title: "ok", api_key: "sk-1", nested: { Authorization: "Bearer x", password: "p", token_count: 3 } }] };
  expect(masked(value)).toEqual({ main: [{ title: "ok", api_key: MASK, nested: { Authorization: MASK, password: MASK, token_count: MASK } }] });
  expect(payloadText(value).text).not.toContain("sk-1");
  expect(isSecretName("subject")).toBe(false);
  expect(isSecretName("client-secret")).toBe(true);
});

test("a payload past the cap is cut and says so", () => {
  const { text, truncated } = payloadText({ big: "x".repeat(MAX_PAYLOAD_CHARS * 2) });
  expect(truncated).toBe(true);
  expect(text.length).toBe(MAX_PAYLOAD_CHARS);
  expect(payloadText({ a: 1 }).truncated).toBe(false);
});

test("a cycle does not hang", () => {
  const a: Record<string, unknown> = { name: "a" };
  a.self = a;
  expect(masked(a)).toEqual({ name: "a", self: "…" });
});

test("a value that cannot be serialised shows nothing of itself, never an unmasked rendering", () => {
  const bad = { password: "p", n: BigInt(1), toString: () => "password=p" };
  expect(payloadText(bad).text).toBe("…");
});
