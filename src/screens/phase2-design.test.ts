// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The phase 2 screens' design rules that a source read can check (oaf-ui#81): every section heading
 * names its colour token like the rest, and no screen picks its own grid or width with an arbitrary
 * value; the shared layout classes in `src/ds/` say how wide things are.
 *
 * The file list is written out: a glob would quietly shrink if a screen moved.
 */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const PHASE_2_SCREENS = [
  "src/screens/m09/RunsList.tsx",
  "src/screens/m09/RunPage.tsx",
  // The run page's body (oaf-ui#116): RunPage loads it lazily.
  "src/screens/m09/RunView.tsx",
  "src/screens/m09/AgentTrace.tsx",
  "src/screens/m09/RunDetails.tsx",
  "src/screens/m09/RunArtifacts.tsx",
  "src/screens/m09/PendingActions.tsx",
  // One request's own page (oaf-ui#137), moved out of PendingActions.tsx.
  "src/screens/m09/PendingActionPage.tsx",
  "src/screens/settings/RunSettings.tsx",
  "src/screens/m09/CancelRun.tsx",
  "src/screens/settings/AlertRules.tsx",
] as const;

const HEADING = /<h[23]\b[^>]*\bclassName="([^"]*)"/g;
const ARBITRARY_LAYOUT = /\b(?:grid-cols|w|min-w|max-w)-\[[^\]]*\]/g;

function headingClasses(source: string): string[] {
  return [...source.matchAll(HEADING)].map((m) => m[1]);
}

test("the heading scan finds the headings it is meant to judge", () => {
  // A pattern that matched nothing would pass the next test on every file.
  const all = PHASE_2_SCREENS.flatMap((f) => headingClasses(readFileSync(f, "utf8")));
  expect(all.length).toBeGreaterThanOrEqual(10);
  expect(headingClasses('<h2 id="x" className="text-base font-semibold">')).toEqual(["text-base font-semibold"]);
  expect('sm:grid-cols-[auto_1fr] w-[12rem]'.match(ARBITRARY_LAYOUT)).toEqual(["grid-cols-[auto_1fr]", "w-[12rem]"]);
});

test.each(PHASE_2_SCREENS)("every section heading in %s names its colour token", (file) => {
  const missing = headingClasses(readFileSync(file, "utf8")).filter((c) => !/\btext-(?:fg|danger)\b/.test(c));
  expect(missing).toEqual([]);
});

test.each(PHASE_2_SCREENS)("%s uses no arbitrary grid or width value", (file) => {
  expect(readFileSync(file, "utf8").match(ARBITRARY_LAYOUT) ?? []).toEqual([]);
});
