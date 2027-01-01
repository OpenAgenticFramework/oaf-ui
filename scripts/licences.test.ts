// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { disallowed, isAllowed, type LicenceEntry } from "./licence-policy";
import { pnpmCommand, prodLicencesJson } from "./pnpm-command";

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
  const raw = prodLicencesJson();
  const report = JSON.parse(raw) as Record<string, LicenceEntry[]>;
  expect(Object.keys(report).length).toBeGreaterThan(0);
  expect(disallowed(report).map((p) => `${p.name}: ${p.license}`)).toEqual([]);
}, 60_000);

test("npm_execpath is used only when it is pnpm", () => {
  const node = "/usr/bin/node";
  // pnpm itself: the script run by node, or a standalone executable.
  expect(pnpmCommand("/home/u/.local/share/pnpm/pnpm.cjs", node)).toEqual({
    file: node,
    prefix: ["/home/u/.local/share/pnpm/pnpm.cjs"],
  });
  expect(pnpmCommand("/opt/pnpm/bin/pnpm.mjs", node)).toEqual({ file: node, prefix: ["/opt/pnpm/bin/pnpm.mjs"] });
  expect(pnpmCommand("/usr/local/bin/pnpm", node)).toEqual({ file: "/usr/local/bin/pnpm", prefix: [] });
  // npm and npx (the issue): not pnpm, so pnpm on PATH, whatever the directory is called.
  for (const execpath of [
    "/usr/lib/node_modules/npm/bin/npx-cli.js",
    "/usr/lib/node_modules/npm/bin/npm-cli.js",
    "/home/u/.local/share/pnpm/global/node_modules/npm/bin/npx-cli.js",
    "/usr/lib/node_modules/yarn/bin/yarn.js",
    "/usr/bin/pnpm-not/run.cjs",
    "",
    undefined,
  ]) {
    expect(pnpmCommand(execpath, node), String(execpath)).toEqual({ file: "pnpm", prefix: [] });
  }
});

test("the licence report is read under npx too", () => {
  const raw = prodLicencesJson("/usr/lib/node_modules/npm/bin/npx-cli.js");
  expect(Object.keys(JSON.parse(raw) as Record<string, LicenceEntry[]>).length).toBeGreaterThan(0);
}, 60_000);
