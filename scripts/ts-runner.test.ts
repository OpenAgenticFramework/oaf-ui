// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The `check:*` policy scripts are TypeScript, and each one must be invoked as exactly
 * `tsx scripts/<name>.ts`.
 *
 * Why a guard exists at all: a **distribution build of Node 22 without type stripping** satisfies
 * `engines.node >= 22.18` and cannot load a `.ts` file. It dies on `ERR_UNKNOWN_FILE_EXTENSION` at
 * `node:internal/modules/esm/get_format` -- an error naming the *script*, so it reads as a broken
 * script rather than a runtime that cannot load it (#208). CI installs an **official** Node build
 * through `actions/setup-node`, where `node scripts/x.ts` runs happily, so **CI cannot catch a
 * revert.** This test is the only thing that can.
 *
 * Why it is a whitelist and not a parser: the first version of this file tried to understand the
 * command -- find a `scripts/*.ts` path, work out its runner, reject `node`. That is a shell parser,
 * and it was wrong twice. Round one missed `node scripts/x.ts&&echo` and passed
 * `tsx scripts/a.ts && node scripts/b.ts` (#219). Round two of the same approach still missed
 * `node scripts/x.ts>out.log`, `cd scripts && node x.ts`, `node scripts/x.mts` and
 * `tsx scripts/a.ts "$(node scripts/b.ts)"`. Every fix added another metacharacter to a list that was
 * never going to be complete.
 *
 * So the rule is inverted. Instead of enumerating what is forbidden, it **selects loosely and permits
 * exactly one form.** Anything mentioning `scripts` and a TypeScript extension must match
 * `tsx scripts/<name>.ts` in full. Every shape above now fails, not because it was anticipated, but
 * because it is not the permitted string.
 *
 * This is deliberately **fail-closed**, so legitimate richer forms fail too: `npx tsx scripts/a.ts`,
 * `pnpm exec tsx scripts/a.ts`, `NODE_ENV=x tsx scripts/a.ts` and
 * `tsx --tsconfig x.json scripts/a.ts` are all rejected. That is the intended trade: a false positive
 * fails loudly here and costs a minute, while a false negative ships six checks that break only on a
 * distro Node and that no gate can see. **If one of those forms is genuinely wanted, widen `ALLOWED`
 * on purpose** rather than loosening the selector.
 *
 * What it still cannot see, so that the limit is written down rather than assumed: a path outside
 * `scripts/` (`node build/x.ts`), a path in a variable (`node $FILE`), and anything outside
 * `package.json`'s `scripts` -- a workflow, a husky hook, a Makefile. No regex reaches those; a real
 * shell parser would not either, since it cannot resolve a wrapper or a variable.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

/**
 * Loose on purpose: anything that so much as mentions `scripts` and a TypeScript extension is in
 * scope. Over-selecting is safe, because the permitted form is checked next; under-selecting is how
 * both earlier versions let a command through.
 */
export function mentionsTsScript(command: string): boolean {
  return /\bscripts\b/.test(command) && /\.(?:[cm]?ts|tsx)\b/.test(command);
}

/**
 * The only invocation permitted: `tsx` and one file directly under `scripts/`. `.tsx` is a TypeScript
 * extension like the others (a future `.tsx` script must not escape the check). Widen this
 * deliberately, never the selector, and not to arguments or nested paths without a decision.
 */
export const ALLOWED = /^tsx scripts\/[\w.-]+\.(?:[cm]?ts|tsx)$/;

/** One readable line per offending script, so a failure says what to do. */
export function offenders(scripts: Record<string, string>): string[] {
  return Object.entries(scripts)
    .filter(([, command]) => mentionsTsScript(command))
    .filter(([, command]) => !ALLOWED.test(command))
    .map(([script, command]) => `scripts.${script}: ${JSON.stringify(command)}`);
}

/** The scripts in scope, whether or not they pass. */
export function selected(scripts: Record<string, string>): string[] {
  return Object.entries(scripts)
    .filter(([, command]) => mentionsTsScript(command))
    .map(([script]) => script);
}

const WHY =
  "A package.json script runs TypeScript from scripts/ in a form other than `tsx scripts/<name>.ts`. " +
  "A distribution build of Node 22 cannot load a .ts file (ERR_UNKNOWN_FILE_EXTENSION) while CI's " +
  "official build can, so CI will not catch this. Use `tsx scripts/<name>.ts`, or widen ALLOWED in " +
  "this file on purpose.";

describe("mentionsTsScript", () => {
  test("selects anything naming scripts and a TypeScript extension, however mangled", () => {
    for (const c of [
      "tsx scripts/a.ts",
      "node scripts/a.ts",
      "node scripts/a.ts>out.log",
      "node scripts/a.ts&&echo",
      "node scripts/a.mts",
      "node scripts/a.tsx",
      "cd scripts && node x.ts",
      'tsx scripts/a.ts "$(node scripts/b.ts)"',
    ]) {
      expect(mentionsTsScript(c), c).toBe(true);
    }
  });

  test("leaves alone the real scripts that are not this", () => {
    for (const c of [
      "vite",
      "tsc -b",
      "eslint .",
      "vitest run",
      "playwright test",
      "tsc -b && vite build",
      "openapi-typescript openapi/v1.json -o src/api/schema.d.ts",
    ]) {
      expect(mentionsTsScript(c), c).toBe(false);
    }
  });
});

describe("offenders", () => {
  const ok = { "check:a": "tsx scripts/a.ts" };

  test("the permitted form passes", () => {
    expect(offenders(ok)).toEqual([]);
    expect(offenders({ "check:a": "tsx scripts/sub-dir.name.ts" })).toEqual([]);
    expect(offenders({ "check:a": "tsx scripts/a.tsx" })).toEqual([]);
  });

  /**
   * One case per shape that has actually got past a version of this file. Each names its fault, so
   * the list is a record of what was wrong rather than a pile of examples.
   */
  test.each([
    ["plain node", "node scripts/a.ts"],
    ["#219 hole 1: glued to an operator", "node scripts/a.ts&&echo ok"],
    ["#219 hole 2: node in a later command", "tsx scripts/a.ts && node scripts/b.ts"],
    ["round 2: output redirection", "node scripts/a.ts>out.log"],
    ["round 2: input redirection", "node scripts/a.ts<in"],
    ["round 2: command substitution after tsx", 'tsx scripts/a.ts "$(node scripts/b.ts)"'],
    ["round 2: cd out of the path shape", "cd scripts && node x.ts"],
    ["round 2: a .mts extension", "node scripts/a.mts"],
    ["a .tsx path run by node", "node scripts/a.tsx"],
    ["a .tsx path with a flag, not widened", "tsx --tsconfig x.json scripts/a.tsx"],
    ["a .tsx path in a nested directory, not widened", "tsx scripts/sub/a.tsx"],
    ["a wrapper hiding node", "npx node scripts/a.ts"],
    ["a wrapper hiding tsx, rejected on purpose", "npx tsx scripts/a.ts"],
    ["an env prefix, rejected on purpose", "NODE_ENV=production tsx scripts/a.ts"],
    ["a flag before the path, rejected on purpose", "tsx --tsconfig x.json scripts/a.ts"],
  ])("flags %s", (_fault, command) => {
    expect(offenders({ "check:planted": command })).toEqual([
      `scripts.check:planted: ${JSON.stringify(command)}`,
    ]);
  });

  test("the message names the script and the command, so a failure is actionable", () => {
    expect(offenders({ "check:x": "node scripts/a.ts" })[0]).toBe('scripts.check:x: "node scripts/a.ts"');
  });
});

describe("package.json", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const scripts = pkg.scripts as Record<string, string>;

  test("every TypeScript script invocation is exactly `tsx scripts/<name>.ts`", () => {
    expect(offenders(scripts), WHY).toEqual([]);
  });

  test("the six are in scope, so an empty selection cannot pass as compliance", () => {
    expect(selected(scripts).length).toBeGreaterThanOrEqual(6);
  });

  test("the control: one planted offender alongside the real scripts IS reported", () => {
    expect(offenders({ ...scripts, "check:planted": "node scripts/bundle-size.ts" })).toEqual([
      'scripts.check:planted: "node scripts/bundle-size.ts"',
    ]);
  });

  test("tsx is a declared devDependency, not borrowed from a transitive one", () => {
    expect(pkg.devDependencies?.tsx).toBeTruthy();
  });
});
