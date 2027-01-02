// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

/**
 * The destructive button rule (oaf-ui#437, COMPONENTS.md "Button", HIG `alerts.md`, Buttons): the confirm of a
 * destructive action the person chose is the normal primary; the red button (the danger variant) is kept for a
 * destructive side effect the person did not pick, and for a standalone destructive button that opens its
 * confirmation. A new red button is a decision to add here, with its reason.
 */
const ALLOWED: Record<string, string> = {
  "src/screens/settings/RunSettings.tsx": "side effect: a shorter keep time deletes older runs",
  "src/screens/settings/Workspace.tsx": "standalone Delete workspace, opens the confirmation",
  "src/screens/m05/ConnectionPage.tsx": "standalone Remove, opens the confirmation",
  "src/ds/canvas/CanvasOutline.tsx": "standalone Remove step while editing (no confirmation)",
  "src/dev/Gallery.tsx": "the design-system gallery shows the variant",
  "src/ds/components/button.test.tsx": "the variant's own busy test",
};

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Spelled in two parts so this file does not match itself. */
const RED = ["variant=", '"danger"'].join("");

test("the red button is used only where the rule keeps it", () => {
  const red = sources("src").filter((path) => readFileSync(path, "utf8").includes(RED));
  expect(red.sort()).toEqual(Object.keys(ALLOWED).sort());
});
