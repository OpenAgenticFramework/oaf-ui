// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { checkContrast, contrastRatio, NON_TEXT_PAIRS, parseTokens, RUN_NODE_STATES, TEXT_PAIRS } from "./contrast";

const tokens = parseTokens(readFileSync("src/ds/tokens.css", "utf8"));
const results = checkContrast(tokens);
const contrast = (theme: "light" | "dark", fg: string, bg: string) => contrastRatio(tokens[theme][fg], tokens[theme][bg]);

test("the contrast formula matches WCAG reference values", () => {
  expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
});

test("test_text_token_pairs_meet_wcag_aa_in_both_themes", () => {
  for (const theme of ["light", "dark"] as const)
    for (const [fg, bg] of TEXT_PAIRS) expect(contrast(theme, fg, bg), `${theme} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
});

test("test_non_text_pairs_meet_3_to_1_in_both_themes", () => {
  for (const theme of ["light", "dark"] as const)
    for (const [fg, bg] of NON_TEXT_PAIRS) expect(contrast(theme, fg, bg), `${theme} ${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
  // Every one of the six state borders is covered, against the page and the canvas.
  for (const s of RUN_NODE_STATES)
    for (const bg of ["page", "canvas"])
      expect(NON_TEXT_PAIRS.some(([f, b]) => f === `status-${s}` && b === bg)).toBe(true);
  expect(results.filter((r) => !r.ok)).toEqual([]);
});

test("the edit canvas's line colours are the ones the contrast check measures against the canvas", () => {
  // canvas.css names the token each React Flow line uses; a token swapped there without a pair here
  // would be drawn unmeasured.
  const css = readFileSync("src/ds/canvas/canvas.css", "utf8");
  const tokenOf = (variable: string) => new RegExp(`${variable}:\\s*var\\(--oaf-([\\w-]+)\\)`).exec(css)?.[1];
  for (const variable of ["--xy-edge-stroke", "--xy-edge-stroke-selected", "--xy-handle-border-color", "--xy-connectionline-stroke"]) {
    const token = tokenOf(variable);
    expect(token, variable).toBeTruthy();
    expect(NON_TEXT_PAIRS.some(([f, b]) => f === token && b === "canvas"), `${variable} → ${token} on canvas`).toBe(true);
  }
  // Node borders (border-strong; danger with a problem) and the selection ring (accent).
  for (const token of ["border-strong", "danger", "accent"]) expect(NON_TEXT_PAIRS.some(([f, b]) => f === token && b === "canvas"), token).toBe(true);
});

test("the dark theme sets its own value for every light colour token", () => {
  const css = readFileSync("src/ds/tokens.css", "utf8");
  const dark = /\n\.dark\s*\{([^}]*)\}/.exec(css)![1];
  const darkNames = new Set([...dark.matchAll(/--oaf-([\w-]+)\s*:/g)].map((m) => m[1]));
  const colours = Object.entries(tokens.light).filter(([, v]) => v.startsWith("#")).map(([k]) => k);
  expect(colours.filter((k) => !darkNames.has(k))).toEqual([]);
});
