// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

/**
 * The destructive button rule (oaf-ui#437, COMPONENTS.md "Button", HIG `alerts.md`, Buttons): the confirm of a
 * destructive action the person chose is the normal primary; the red button (the danger variant) is kept for a
 * destructive side effect the person did not pick, and for a standalone destructive button that opens its
 * confirmation. A new red button is a decision to add here, with its reason and count.
 */
const ALLOWED: Record<string, { count: number; why: string }> = {
  "src/screens/settings/RunSettings.tsx": { count: 1, why: "side effect: a shorter keep time deletes older runs" },
  "src/screens/settings/Workspace.tsx": { count: 1, why: "standalone Delete workspace, opens the confirmation (its confirm is the primary)" },
  "src/screens/m05/ConnectionPage.tsx": { count: 1, why: "standalone Remove, opens the confirmation (its confirm is the primary)" },
  "src/ds/canvas/CanvasOutline.tsx": { count: 1, why: "standalone Remove step while editing (no confirmation)" },
  "src/dev/Gallery.tsx": { count: 2, why: "the design-system gallery shows the variant, at rest and busy" },
  "src/ds/components/button.test.tsx": { count: 1, why: "the variant's own busy test" },
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * Every way a button is made red: `variant="danger"`, `variant={'danger'}`, a conditional such as
 * `variant={x ? "danger" : "primary"}`, and `buttonVariants({ variant: "danger" })`. This file is left out: it
 * spells each of them to test the pattern.
 */
const RED = /variant(?:=\{[^}]*?["']danger["'][^}]*\}|=["']danger["']|:\s*["']danger["'])/g;
const SELF = join("src", "ds", "destructiveButton.test.ts");

test("the red button is used only where the rule keeps it, as many times as listed", () => {
  const found = Object.fromEntries(
    sources("src")
      .filter((path) => path !== SELF)
      .map((path) => [path, (readFileSync(path, "utf8").match(RED) ?? []).length] as const)
      .filter(([, count]) => count > 0),
  );
  expect(found).toEqual(Object.fromEntries(Object.entries(ALLOWED).map(([path, { count }]) => [path, count])));
});

test("the pattern catches each spelling of a red button", () => {
  for (const spelling of [`variant="danger"`, `variant='danger'`, `variant={"danger"}`, `variant={busy ? "danger" : "primary"}`, `buttonVariants({ variant: "danger" })`]) {
    expect(spelling.match(RED), spelling).toHaveLength(1);
  }
  expect(`variant="primary"`.match(RED)).toBeNull();
  expect(`tone="danger"`.match(RED)).toBeNull();
});
