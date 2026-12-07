// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { execFileSync } from "node:child_process";
import { describe, expect, test } from "vitest";
import { collisions, modulePath } from "./module-case-policy";

describe("modulePath", () => {
  test("strips an extension TypeScript would have tried", () => {
    expect(modulePath("src/a/Foo.tsx")).toBe("src/a/Foo");
    expect(modulePath("src/a/foo.ts")).toBe("src/a/foo");
    expect(modulePath("scripts/x.mjs")).toBe("scripts/x");
  });

  test("takes .d.ts whole, so a declaration shares its implementation's module path", () => {
    expect(modulePath("src/api/schema.d.ts")).toBe("src/api/schema");
  });

  test("ignores a file nothing would resolve to", () => {
    expect(modulePath("README.md")).toBeNull();
    expect(modulePath("src/i18n/en.json")).toBeNull();
    expect(modulePath(".github/pull_request_template.md")).toBeNull();
  });
});

describe("collisions fires on", () => {
  // One case per fault. The first three are the real pairs from oaf-ui#177.
  test.each([
    ["the component/helper pair", ["src/ds/patterns/SchemaForm.tsx", "src/ds/patterns/schemaForm.ts"]],
    ["a second such pair", ["src/screens/m08/RunNow.tsx", "src/screens/m08/runNow.ts"]],
    ["a third such pair", ["src/screens/m15/ChangeDiff.tsx", "src/screens/m15/changeDiff.ts"]],
    ["one extension, two cases", ["src/a/Foo.ts", "src/a/foo.ts"]],
    ["a mid-word case difference", ["src/a/runNow.ts", "src/a/runnow.tsx"]],
    ["a directory differing by case", ["src/DS/x.ts", "src/ds/x.ts"]],
  ])("%s", (_name, files) => {
    const found = collisions(files);
    expect(found).toHaveLength(1);
    expect(found[0]!.files).toEqual(files);
  });
});

describe("collisions stays silent on", () => {
  // Each of these is a shape the repository legitimately holds. A detector that flagged any of
  // them would be removed rather than fixed, so they matter as much as the cases above.
  test.each([
    ["a test file beside its component", ["src/ds/patterns/SchemaForm.tsx", "src/ds/patterns/schemaForm.test.ts"]],
    ["the names this ticket moved to", ["src/ds/patterns/SchemaForm.tsx", "src/ds/patterns/schemaFormModel.ts"]],
    ["a declaration beside its module", ["src/api/schema.ts", "src/api/schema.d.ts"]],
    ["two suffixed declarations", ["src/api/schema.d.ts", "src/api/schema.pending.d.ts"]],
    ["the same basename in two directories", ["src/a/Foo.ts", "src/b/foo.ts"]],
    ["both spellings of a non-module file", [".github/PULL_REQUEST_TEMPLATE.md", ".github/pull_request_template.md"]],
    ["an empty list", []],
  ])("%s", (_name, files) => {
    expect(collisions(files)).toEqual([]);
  });
});

test("the detector discriminates: the pre-fix tree collides, this tree does not", () => {
  // Negative control on the control. Were the case-fold dropped, the pre-fix list below would
  // come back clean and every case above would still pass, because none of them asserts that a
  // REAL tree is dirty. This is the assertion that would go red.
  const preFix = [
    "src/ds/patterns/SchemaForm.tsx",
    "src/ds/patterns/schemaForm.ts",
    "src/ds/patterns/schemaForm.test.ts",
    "src/screens/m08/RunNow.tsx",
    "src/screens/m08/runNow.ts",
    "src/screens/m15/ChangeDiff.tsx",
    "src/screens/m15/changeDiff.ts",
  ];
  expect(collisions(preFix).map((c) => c.module)).toEqual([
    "src/ds/patterns/schemaform",
    "src/screens/m08/runnow",
    "src/screens/m15/changediff",
  ]);

  const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((f) => f.length > 0);
  expect(tracked.length).toBeGreaterThan(100); // a short list would make the next line vacuous
  expect(collisions(tracked)).toEqual([]);
});
