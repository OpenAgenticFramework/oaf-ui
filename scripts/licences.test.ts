// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { disallowed, isAllowed, type LicenceEntry } from "./licence-policy";

test("the policy reads SPDX expressions", () => {
  expect(isAllowed("MIT")).toBe(true);
  expect(isAllowed("Apache-2.0")).toBe(true);
  expect(isAllowed("(MIT OR GPL-3.0)")).toBe(true);
  expect(isAllowed("MIT AND ISC")).toBe(true);
  expect(isAllowed("MIT AND GPL-3.0")).toBe(false);
  expect(isAllowed("MPL-2.0")).toBe(false);
  expect(isAllowed("0BSD")).toBe(true);
  expect(isAllowed("BSD-4-Clause")).toBe(false);
  expect(isAllowed("Unknown")).toBe(false);
  expect(isAllowed("")).toBe(false);
  // Parentheses bind: the GPL part is mandatory whichever alternative is taken.
  expect(isAllowed("(MIT OR ISC) AND GPL-3.0")).toBe(false);
  expect(isAllowed("GPL-3.0 AND (MIT OR ISC)")).toBe(false);
  expect(isAllowed("(MIT AND GPL-3.0) OR Apache-2.0")).toBe(true);
  expect(isAllowed("MIT OR ISC AND GPL-3.0")).toBe(true); // AND binds tighter: MIT alone suffices
  expect(isAllowed("(MIT")).toBe(false); // malformed is refused, not guessed
});

test("test_runtime_dependency_licences_are_allowlisted", () => {
  const pnpm = process.env.npm_execpath;
  const args = ["licenses", "list", "--prod", "--json"];
  const raw = pnpm?.match(/\.c?js$/)
    ? execFileSync(process.execPath, [pnpm, ...args], { encoding: "utf8" })
    : execFileSync(pnpm ?? "pnpm", args, { encoding: "utf8" });
  const report = JSON.parse(raw) as Record<string, LicenceEntry[]>;
  expect(Object.keys(report).length).toBeGreaterThan(0);
  expect(disallowed(report).map((p) => `${p.name}: ${p.license}`)).toEqual([]);
}, 60_000);
