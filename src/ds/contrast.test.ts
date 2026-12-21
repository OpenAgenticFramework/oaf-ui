// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { checkContrast, contrastRatio, mixSrgb, NODE_STATE_RUN_STATUS, NON_TEXT_PAIRS, parseTokens, RUN_NODE_STATES, RUN_STATUSES, TEXT_PAIRS } from "./contrast";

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
  // Every run status icon (and so every node state's line) is covered, against the page and the canvas.
  for (const s of RUN_STATUSES)
    for (const bg of ["color-bg-page", "color-bg-canvas"])
      expect(NON_TEXT_PAIRS.some(([f, b]) => f === `run-status-${s}-icon` && b === bg)).toBe(true);
  for (const s of RUN_NODE_STATES) expect(RUN_STATUSES).toContain(NODE_STATE_RUN_STATUS[s]);
  expect(results.filter((r) => !r.ok)).toEqual([]);
});

test("the node states' Tailwind colours are the run-status tokens the check measures", () => {
  const css = readFileSync("src/index.css", "utf8");
  for (const s of RUN_NODE_STATES) {
    const run = NODE_STATE_RUN_STATUS[s];
    expect(css).toContain(`--color-status-${s}: var(--oaf-run-status-${run}-icon);`);
    expect(css).toContain(`--color-status-${s}-bg: var(--oaf-run-status-${run}-bg);`);
    expect(css).toContain(`--color-status-${s}-fg: var(--oaf-run-status-${run}-fg);`);
  }
});

test("the edit canvas's line colours are the ones the contrast check measures against the canvas", () => {
  // canvas.css names the token each React Flow line uses; a token swapped there without a pair here
  // would be drawn unmeasured.
  const css = readFileSync("src/ds/canvas/canvas.css", "utf8");
  const tokenOf = (variable: string) => new RegExp(`${variable}:\\s*var\\(--oaf-([\\w-]+)\\)`).exec(css)?.[1];
  for (const variable of ["--xy-edge-stroke", "--xy-edge-stroke-selected", "--xy-handle-border-color", "--xy-connectionline-stroke"]) {
    const token = tokenOf(variable);
    expect(token, variable).toBeTruthy();
    expect(NON_TEXT_PAIRS.some(([f, b]) => f === token && b === "color-bg-canvas"), `${variable} → ${token} on canvas`).toBe(true);
  }
  // Node borders (border-strong; danger with a problem) and the selection ring (accent).
  for (const token of ["color-border-strong", "color-danger", "color-accent"])
    expect(NON_TEXT_PAIRS.some(([f, b]) => f === token && b === "color-bg-canvas"), token).toBe(true);
});

test("the dark theme sets its own value for every themed colour", () => {
  const css = readFileSync("src/ds/tokens.css", "utf8");
  const block = (selector: string) => new RegExp(`\\n${selector}\\s*\\{([^}]*)\\}`).exec(css)![1];
  const names = (body: string) => new Set([...body.matchAll(/--oaf-([\w-]+)\s*:/g)].map((m) => m[1]));
  const light = names(block(":root(?=\\s*\\{\\s*color-scheme: light)"));
  const dark = names(block("\\.dark"));
  expect([...light].filter((k) => !dark.has(k))).toEqual([]);
  expect([...dark].filter((k) => !light.has(k))).toEqual([]);
});

test("derived colours are computed like the browser's color-mix and match the mockups", () => {
  expect(mixSrgb("#2c4a9e", "#1b1b1b", 0.8)).toBe("#294184");
  expect(tokens.light["color-accent-hover"]).toBe("#294184");
  expect(tokens.dark["color-bg-selected"]).toBe("#252931");
  // Dark is a full set: the root's light values are overridden, not left behind.
  expect(tokens.dark["color-bg-page"]).toBe("#111111");
  expect(tokens.light["color-bg-page"]).toBe("#fafafa");
});

test("an unused step's outline is the border-strong that check:contrast holds to 3:1 on the canvas and the page (SC 1.4.11)", () => {
  const css = readFileSync("src/ds/canvas/shape.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector: string) => new RegExp(`${selector.replace(/[[\]".]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  const unused = rule('.oaf-shape[data-tone="unused"]');
  // Same ink as an idle step (the default of `.oaf-shape`), on the page colour: only the quiet `border` is ruled out.
  expect(unused).toContain("color: var(--oaf-color-border-strong)");
  expect(unused).toContain("--_fill: var(--oaf-color-bg-page)");
  expect(rule(".oaf-shape")).toContain("color: var(--oaf-color-border-strong)");
  // Told apart from idle (solid on surface) by its dashes.
  expect(rule('.oaf-shape[data-tone="unused"] .oaf-shape__outline')).toContain("stroke-dasharray");
  for (const bg of ["color-bg-canvas", "color-bg-page"]) {
    expect(NON_TEXT_PAIRS.some(([f, b]) => f === "color-border-strong" && b === bg)).toBe(true);
    for (const theme of ["light", "dark"] as const) expect(contrast(theme, "color-border-strong", bg), `${theme} on ${bg}`).toBeGreaterThanOrEqual(3);
  }
});
