// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";
import { sha256Hex } from "./sha256";

afterEach(() => vi.unstubAllGlobals());

const reference = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

test("matches the standard test vectors", () => {
  expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
  );
});

test("matches node across every padding boundary and multi-byte text", () => {
  // 55, 56 and 64 bytes are where the length field stops fitting in the last block.
  for (let n = 0; n <= 130; n++) {
    const text = "x".repeat(n);
    expect(sha256Hex(text)).toBe(reference(text));
  }
  for (const text of ["ñandú", "日本語のテキスト", "emoji 🙂 text", "a".repeat(1000)]) {
    expect(sha256Hex(text)).toBe(reference(text));
  }
});

test("needs no crypto.subtle (a plain-HTTP page on a LAN address has none)", () => {
  vi.stubGlobal("crypto", {});
  expect(sha256Hex("verifier")).toBe(reference("verifier"));
});
