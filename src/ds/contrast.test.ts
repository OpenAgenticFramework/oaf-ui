// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  checkContrast,
  checkDistinctness,
  checkNeutrals,
  contrastRatio,
  DISTINCT_FROM_ACCENT,
  hueDistance,
  MATERIAL_WORDS,
  mixSrgb,
  NEUTRAL_MAX_CHROMA,
  NEUTRAL_TINT_CHROMA,
  NODE_STATE_RUN_STATUS,
  NON_TEXT_PAIRS,
  oklch,
  parseTokens,
  RUN_NODE_STATES,
  RUN_STATUSES,
  STEP_PAIRS,
  SUBTLE_STEP_PAIRS,
  TEXT_PAIRS,
  VIOLET_HUES,
  type TokenSets,
  withMaterialGrounds,
} from "./contrast";

const tokens = parseTokens(readFileSync("src/ds/tokens.css", "utf8"));
const results = checkContrast(tokens);
const grounds = { light: withMaterialGrounds(tokens.light), dark: withMaterialGrounds(tokens.dark) };
const contrast = (theme: "light" | "dark", fg: string, bg: string) => contrastRatio(grounds[theme][fg], grounds[theme][bg]);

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
  expect(mixSrgb("#2c4a9e", "#161b21", 0.8)).toBe("#284185");
  expect(mixSrgb("#0050d7", "#161b21", 0.8)).toBe("#0445b3");
  expect(tokens.light["color-accent-hover"]).toBe("#0445b3");
  expect(tokens.dark["color-bg-selected"]).toBe("#1c2837");
  // Dark is a full set: the root's light values are overridden, not left behind.
  expect(tokens.dark["color-bg-page"]).toBe("#0d1116");
  expect(tokens.light["color-bg-page"]).toBe("#f9fafc");
});

test("the feedback roles resolve to the approved colours in both themes", () => {
  expect(tokens.light["color-activity"]).toBe("#a8237a");
  expect(tokens.dark["color-activity"]).toBe("#fbb0e0");
  expect(tokens.light["color-activity-bg"]).toBe("#fbeef6");
  expect(tokens.dark["color-activity-bg"]).toBe("#2a1424");
  expect(tokens.light["color-needs-you"]).toBe("#0f6a7a");
  expect(tokens.dark["color-needs-you"]).toBe("#5ec4d4");
  expect(tokens.light["color-fg-on-needs-you"]).toBe("#ffffff");
  expect(tokens.dark["color-fg-on-needs-you"]).toBe("#0d1116");
  for (const theme of ["light", "dark"] as const) {
    const t = tokens[theme];
    // Working, starting and queued read the activity tone; the diagram's live edge too.
    for (const s of ["running", "starting", "queued"]) {
      expect(t[`run-status-${s}-icon`]).toBe(t["color-activity"]);
      expect(t[`run-status-${s}-bg`]).toBe(t["color-activity-bg"]);
    }
    expect(t["diagram-edge-color-active"]).toBe(t["color-activity"]);
    // A step not reached yet stays neutral; Needs you is solid; timed out is a warning.
    expect(t["run-status-pending-icon"]).toBe(t["color-fg-muted"]);
    expect(t["run-status-waiting-fill"]).toBe(t["color-needs-you"]);
    expect(t["run-status-waiting-on-fill"]).toBe(t["color-fg-on-needs-you"]);
    expect(t["run-status-timed-out-icon"]).toBe(t["color-warning"]);
    // Aliases.
    expect(t["color-empty"]).toBe(t["color-info"]);
    expect(t["color-blocked"]).toBe(t["color-warning"]);
    expect(t["color-offline"]).toBe(t["color-warning"]);
    expect(t["color-online"]).toBe(t["color-success"]);
  }
});

test("the feedback pairs of the design notes are measured", () => {
  const has = (list: readonly (readonly [string, string])[], fg: string, bg: string) => list.some(([f, b]) => f === fg && b === bg);
  for (const bg of ["color-bg-page", "color-bg-surface", "color-bg-subtle", "color-activity-bg"]) expect(has(TEXT_PAIRS, "color-activity", bg), bg).toBe(true);
  for (const bg of ["color-bg-page", "color-bg-surface", "color-bg-subtle", "color-needs-you-bg"]) expect(has(TEXT_PAIRS, "color-needs-you", bg), bg).toBe(true);
  for (const fg of ["color-fg", "color-fg-muted"]) {
    expect(has(TEXT_PAIRS, fg, "color-activity-bg")).toBe(true);
    expect(has(TEXT_PAIRS, fg, "color-needs-you-bg")).toBe(true);
  }
  expect(has(TEXT_PAIRS, "color-fg-on-needs-you", "color-needs-you")).toBe(true);
  for (const bg of ["color-bg-page", "color-bg-surface", "color-bg-subtle"]) {
    expect(has(TEXT_PAIRS, "field-error-color", bg), bg).toBe(true);
    expect(has(NON_TEXT_PAIRS, "field-error-border", bg), bg).toBe(true);
  }
  expect(has(NON_TEXT_PAIRS, "color-activity", "activity-track")).toBe(true);
  expect(has(NON_TEXT_PAIRS, "canvas-node-ring-needs-you", "color-bg-canvas")).toBe(true);
  // Every tone icon on every ground and on its own tint.
  for (const tone of ["success", "warning", "danger", "info", "activity", "needs-you", "empty", "blocked", "offline", "online"])
    for (const bg of ["color-bg-page", "color-bg-surface", "color-bg-subtle", "color-bg-canvas", `color-${tone}-bg`])
      expect(has(NON_TEXT_PAIRS, `color-${tone}`, bg), `${tone} on ${bg}`).toBe(true);
});

test("OKLCH hues match reference values", () => {
  expect(oklch("#ff0000")[2]).toBeCloseTo(29.2, 0);
  expect(oklch("#0000ff")[2]).toBeCloseTo(264.1, 0);
  expect(oklch("#ffffff")[0]).toBeCloseTo(1, 3);
  // The way round the circle is the short one.
  expect(hueDistance("#ff0000", "#ff00ff")).toBeLessThan(180);
});

test("every status colour stays at least 40 degrees in hue from the accent in both themes", () => {
  const hues = checkDistinctness(tokens);
  expect(hues).toHaveLength(DISTINCT_FROM_ACCENT.length * 2);
  expect(hues.filter((h) => !h.ok)).toEqual([]);
});

describe("accent B, the brighter blue (user, 2026-12-28)", () => {
  const css = readFileSync("src/ds/tokens.css", "utf8");
  const more = parseTokens(css, "more");

  test("the accent is #0050d7 light, #5fa7ff dark, #0044be light and #7db8ff dark with increased contrast", () => {
    expect(tokens.light["color-accent"]).toBe("#0050d7");
    expect(tokens.dark["color-accent"]).toBe("#5fa7ff");
    expect(more.light["color-accent"]).toBe("#0044be");
    expect(more.dark["color-accent"]).toBe("#7db8ff");
  });

  test("the dark accent with increased contrast is lighter, passes every pair and keeps its hue distances", () => {
    // HIG color.md: an increased contrast option for each light and dark variant.
    expect(contrastRatio(more.dark["color-accent"], "#000000")).toBeGreaterThan(contrastRatio(tokens.dark["color-accent"], "#000000"));
    for (const bg of ["color-bg-page", "color-bg-surface", "color-bg-subtle", "color-bg-selected", "color-bg-active"])
      expect(contrastRatio(more.dark["color-accent"], more.dark[bg]), bg).toBeGreaterThan(contrastRatio(tokens.dark["color-accent"], more.dark[bg]));
    expect(contrastRatio(more.dark["color-fg-on-accent"], more.dark["color-accent"])).toBeGreaterThanOrEqual(4.5);
    expect(checkDistinctness(more, "more").filter((h) => h.theme === "dark" && !h.ok)).toEqual([]);
  });

  test("every accent pair passes in both themes of both variants", () => {
    const accentPair = (r: { fg: string; bg: string }) => [r.fg, r.bg].some((t) => /^color-(accent|focus|fg-on-accent)/.test(t) || t === "color-bg-selected");
    for (const [set, variant] of [[tokens, "standard"], [more, "more"]] as const) {
      const pairs = checkContrast(set, variant).filter(accentPair);
      expect(pairs.length, variant).toBeGreaterThan(20);
      expect(pairs.filter((r) => !r.ok), variant).toEqual([]);
      for (const theme of ["light", "dark"] as const) {
        // Accent text on the selected fill is the tightest pair (30% light, 20% dark with increased contrast).
        expect(contrastRatio(set[theme]["color-accent"], set[theme]["color-bg-selected"]), `${variant} ${theme}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(set[theme]["color-fg-on-accent"], set[theme]["color-accent-hover"]), `${variant} ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("the hue distances from the status tones are the ones of the decision note", () => {
    const at = (theme: "light" | "dark", token: string) =>
      Math.round(checkDistinctness(tokens).find((h) => h.theme === theme && h.token === `color-${token}`)!.degrees);
    expect([at("light", "activity"), at("light", "needs-you"), at("light", "info"), at("light", "success"), at("light", "danger"), at("light", "warning")]).toEqual([
      85, 48, 48, 111, 127, 165,
    ]);
    expect([at("dark", "activity"), at("dark", "needs-you"), at("dark", "info"), at("dark", "success"), at("dark", "danger"), at("dark", "warning")]).toEqual([
      86, 46, 46, 99, 132, 176,
    ]);
    // The reference's dark blue sits 32 degrees from the dark teal (Needs you, info): an override with it fails.
    const reference = parseTokens(`${css}\n:root { --oaf-brand-accent-dark: #4bb2f6; }`);
    expect(checkDistinctness(reference).filter((h) => !h.ok).map((h) => `${h.theme} ${h.token}`)).toEqual(["dark color-needs-you", "dark color-info"]);
  });

  test("the focus ring is checked on the pressed fill (bg-active)", () => {
    expect(NON_TEXT_PAIRS).toContainEqual(["color-focus", "color-bg-active"]);
    for (const [set, variant] of [[tokens, "standard"], [more, "more"]] as const)
      for (const theme of ["light", "dark"] as const)
        expect(contrastRatio(set[theme]["color-focus"], set[theme]["color-bg-active"]), `${variant} ${theme}`).toBeGreaterThanOrEqual(3);
  });

  test("an installation's accent is not replaced by the increased-contrast blue", () => {
    // The override is a plain `:root` rule read after tokens.css: it wins with increased contrast too.
    const branded = parseTokens(`${css}\n:root { --oaf-brand-accent: #1d6b3a; --oaf-brand-accent-dark: #7fd6a0; }`, "more");
    expect(branded.light["color-accent"]).toBe("#1d6b3a");
    expect(branded.dark["color-accent"]).toBe("#7fd6a0");
  });
});

test("a brand accent too close to a status colour is reported", () => {
  // An installation rebrands to a pink accent: activity (magenta) now collides with it.
  const branded = parseTokens(readFileSync("src/ds/tokens.css", "utf8") + "\n:root { --oaf-brand-accent: #b0307f; --oaf-brand-accent-dark: #f5a3d8; }");
  const close = checkDistinctness(branded).filter((h) => !h.ok);
  expect(close.map((h) => `${h.theme} ${h.token}`)).toEqual(expect.arrayContaining(["light color-activity", "dark color-activity"]));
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

describe("increased contrast (prefers-contrast: more)", () => {
  const css = readFileSync("src/ds/tokens.css", "utf8");
  const more = parseTokens(css, "more");
  const ratio = (set: TokenSets, theme: "light" | "dark", fg: string, bg: string) => contrastRatio(set[theme][fg], set[theme][bg]);

  test("every pair, every fill step and every hue distance passes in both themes", () => {
    const results = checkContrast(more, "more");
    expect(results.filter((r) => r.kind === "step")).toHaveLength((STEP_PAIRS.length + SUBTLE_STEP_PAIRS.length) * 2);
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(checkDistinctness(more, "more").filter((h) => !h.ok)).toEqual([]);
    // The step check belongs to the increased-contrast variant only.
    expect(checkContrast(tokens).some((r) => r.kind === "step")).toBe(false);
  });

  test("the quiet fill keeps a step from the page, and the text selection shows on a selected row", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(more[theme]["color-bg-subtle"], theme).not.toBe(more[theme]["color-bg-page"]);
      expect(ratio(more, theme, "color-bg-subtle", "color-bg-page"), theme).toBeGreaterThanOrEqual(ratio(tokens, theme, "color-bg-subtle", "color-bg-page"));
      expect(more[theme]["color-bg-selected"], theme).not.toBe(more[theme]["color-selection"]);
    }
  });

  test("decorative lines take the control line's value and fg-subtle takes fg-muted's", () => {
    for (const theme of ["light", "dark"] as const) {
      expect(more[theme]["color-border"], theme).toBe(tokens[theme]["color-border-strong"]);
      expect(more[theme]["color-fg-subtle"], theme).toBe(tokens[theme]["color-fg-muted"]);
      // Control lines, muted text and the page step all get stronger than in the standard variant.
      for (const [fg, bg] of [
        ["color-border-strong", "color-bg-surface"],
        ["color-fg-muted", "color-bg-surface"],
        ["color-fg", "color-bg-surface"],
        ["color-bg-surface", "color-bg-page"],
        ["color-bg-hover", "color-bg-surface"],
        ["color-bg-selected", "color-bg-surface"],
      ] as const)
        expect(ratio(more, theme, fg, bg), `${theme} ${fg} on ${bg}`).toBeGreaterThan(ratio(tokens, theme, fg, bg));
      expect(ratio(more, theme, "color-border", "color-bg-surface"), theme).toBeGreaterThanOrEqual(3);
      expect(Number(more[theme]["focus-ring-width"].replace("px", ""))).toBeGreaterThan(Number(tokens[theme]["focus-ring-width"].replace("px", "")));
    }
  });

  test("the standard variant ignores the block, and other media blocks never count", () => {
    expect(tokens.light["color-border"]).not.toBe(more.light["color-border"]);
    const probe = ":root { --oaf-x: #000000; }\n@media (prefers-reduced-motion: reduce) { :root { --oaf-x: #111111; } }\n@media (prefers-contrast: more) { :root { --oaf-x: #222222; } }";
    expect(parseTokens(probe).light.x).toBe("#000000");
    expect(parseTokens(probe, "more").light.x).toBe("#222222");
  });

  test("a brand override is checked in the increased-contrast variant too, read after tokens.css", () => {
    const branded = parseTokens(`${css}\n:root { --oaf-brand-accent: #b0307f; --oaf-brand-accent-dark: #f5a3d8; }`, "more");
    expect(branded.light["color-accent"]).toBe("#b0307f");
    const close = checkDistinctness(branded, "more").filter((h) => !h.ok);
    expect(close.map((h) => `${h.theme} ${h.token}`)).toEqual(expect.arrayContaining(["light color-activity", "dark color-activity"]));
    // A brand stylesheet may bring its own increased-contrast accent; it wins only in that variant.
    const own = `${css}\n@media (prefers-contrast: more) { :root { --oaf-brand-accent: #1f3a80; } }`;
    expect(parseTokens(own, "more").light["color-accent"]).toBe("#1f3a80");
    expect(parseTokens(own).light["color-accent"]).toBe(tokens.light["color-accent"]);
  });

  test("the light and dark blocks of the variant name the same tokens", () => {
    // The theme block (the brand's own increased-contrast accent has a block of its own, on :root only).
    const blocks = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/@media \(prefers-contrast: more\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    const block = blocks.find((b) => b.includes(".dark {"))!;
    expect(block).toBeDefined();
    const names = (selector: string) =>
      new Set([...(new RegExp(`\\n  ${selector}\\s*\\{([^}]*)\\}`).exec(block)?.[1] ?? "").matchAll(/--oaf-([\w-]+)\s*:/g)].map((m) => m[1]));
    const light = names(":root");
    const dark = names("\\.dark");
    expect(light.size).toBeGreaterThan(0);
    expect([...light].filter((k) => !dark.has(k))).toEqual([]);
    expect([...dark].filter((k) => !light.has(k))).toEqual([]);
  });
});

test("the floating layer's material composes its worst grounds from the surface tint and its opacity", () => {
  // 92 % of the light surface (#ffffff) over black is 0.92 * 255 = 234.6, so #ebebeb; over white it stays white.
  expect(grounds.light["material-over-black"]).toBe("#ebebeb");
  expect(grounds.light["material-over-white"]).toBe("#ffffff");
  // The dark surface (#13171c) at 92 % over white: red 19 * 0.92 + 255 * 0.08 = 37.88, so 0x26; #262a2e in all.
  expect(grounds.dark["material-over-white"]).toBe("#262a2e");
  expect(grounds.dark["material-over-black"]).toBe(mixSrgb("#13171c", "#000000", 0.92));
  // A set without the material tokens is left as it is.
  expect(withMaterialGrounds({ "color-fg": "#000000" })).toEqual({ "color-fg": "#000000" });
});

test("text and icons on the material hold 4.5:1 and 3:1 over a pure white and a pure black ground", () => {
  for (const theme of ["light", "dark"] as const)
    for (const ground of ["material-over-white", "material-over-black"]) {
      expect(contrast(theme, "color-fg", ground), `${theme} fg on ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme, "color-fg-muted", ground), `${theme} fg-muted on ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme, "color-focus", ground), `${theme} focus on ${ground}`).toBeGreaterThanOrEqual(3);
    }
  // The pairs are in the lists check:contrast reads, so a token change cannot skip them.
  expect(TEXT_PAIRS).toContainEqual(["color-fg-muted", "material-over-black"]);
  expect(NON_TEXT_PAIRS).toContainEqual(["color-focus", "material-hover-over-white"]);
  expect(results.filter((r) => r.bg.startsWith("material-") && !r.ok)).toEqual([]);
});

test("the status and accent words drawn on the material are held to 4.5:1 over its worst grounds at rest, in both themes", () => {
  // The words a view draws straight on the material (TOKENS.md "Material"): what set its opacity to 92 %.
  expect([...MATERIAL_WORDS]).toEqual(["success", "warning", "danger", "activity", "offline", "blocked", "accent"]);
  for (const word of MATERIAL_WORDS)
    for (const ground of ["material-over-white", "material-over-black"]) {
      expect(TEXT_PAIRS, `${word} on ${ground} is checked`).toContainEqual([`color-${word}`, ground]);
      for (const theme of ["light", "dark"] as const) expect(contrast(theme, `color-${word}`, ground), `${theme} ${word} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
});

test("the material falls back to the solid surface without a backdrop filter, in WebKit, with more contrast and with less transparency", () => {
  const css = readFileSync("src/ds/tokens.css", "utf8");
  const solid = /--oaf-material-bg: var\(--oaf-material-tint\);[\s\S]*?--oaf-material-filter: none;[\s\S]*?--oaf-material-border: var\(--oaf-color-border-strong\);/;
  const block = (at: string) => css.slice(css.indexOf(at), css.indexOf("}\n}", css.indexOf(at)));
  expect(block("@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))")).toMatch(solid);
  expect(block("@media (prefers-contrast: more), (prefers-reduced-transparency: reduce)")).toMatch(solid);
  // WebKit draws it solid too, until a real iPhone shows the measured cost is gone.
  expect(block("@supports (-webkit-backdrop-filter: blur(1px)) {")).toMatch(solid);
});

describe("neutrals N1: a cool cast, never violet", () => {
  test("every ref-gray step of tokens.css passes", () => {
    for (const contrast of ["standard", "more"] as const)
      for (const theme of ["light", "dark"] as const) {
        const checked = checkNeutrals(parseTokens(readFileSync("src/ds/tokens.css", "utf8"), contrast)[theme]);
        expect(checked.length).toBeGreaterThanOrEqual(19);
        expect(checked.filter((r) => !r.ok)).toEqual([]);
      }
  });

  test("the N1 ramp sits at hue 248 to 265 with chroma 0.015 at most, and steps 75 to 950 are tinted", () => {
    const steps = checkNeutrals(tokens.light);
    const mid = steps.filter((r) => {
      const n = Number(r.token.replace("ref-gray-", ""));
      return n >= 75 && n <= 950;
    });
    expect(mid.length).toBeGreaterThanOrEqual(15);
    // Pure greys (chroma 0) fail here: the cast is the decision.
    for (const r of mid) expect(r.chroma, r.token).toBeGreaterThanOrEqual(0.004);
    for (const r of steps.filter((r) => r.chroma > 0.001)) {
      expect(r.chroma, r.token).toBeLessThanOrEqual(NEUTRAL_MAX_CHROMA);
      expect(r.hue, r.token).toBeGreaterThanOrEqual(248);
      expect(r.hue, r.token).toBeLessThan(VIOLET_HUES[0]);
    }
  });

  test("pure greys and the rounded near-whites pass", () => {
    const ok = checkNeutrals({ "ref-gray-0": "#ffffff", "ref-gray-25": "#f9fafc", "ref-gray-500": "#6b6b6b", "ref-gray-1000": "#000000" });
    expect(ok.every((r) => r.ok)).toBe(true);
  });

  test("a lilac step fails, and so does one with too much chroma", () => {
    // A faint lilac, under the chroma cap: only the hue band catches it.
    const [lilac, blue, violet] = checkNeutrals({ "ref-gray-500": "#68676f", "ref-gray-600": "#4a5a70", "ref-gray-700": "#3d3550" });
    expect(lilac.chroma).toBeLessThanOrEqual(NEUTRAL_MAX_CHROMA);
    expect(lilac.hue).toBeGreaterThan(VIOLET_HUES[0]);
    expect(lilac.ok).toBe(false);
    expect(blue.chroma).toBeGreaterThan(NEUTRAL_MAX_CHROMA);
    expect(blue.ok).toBe(false);
    expect(violet.ok).toBe(false);
  });

  test("a faint lilac under chroma 0.01 fails, from a brand file too", () => {
    // #646268: OKLCH hue 301, chroma 0.0097, about as visible as the approved cast.
    const [faint] = checkNeutrals({ "ref-gray-500": "#646268" });
    expect(faint.chroma).toBeLessThan(0.01);
    expect(faint.chroma).toBeGreaterThanOrEqual(NEUTRAL_TINT_CHROMA);
    expect(faint.ok).toBe(false);
    const branded = parseTokens(`${readFileSync("src/ds/tokens.css", "utf8")}\n:root { --oaf-ref-gray-500: #646268; }`);
    expect(checkNeutrals(branded.light).filter((r) => !r.ok).map((r) => r.token)).toEqual(["ref-gray-500"]);
  });

  test("only ref-gray tokens are checked", () => {
    expect(checkNeutrals({ "ref-avatar-violet-ink-light": "#654a8f", "color-fg": "#161b21" })).toEqual([]);
  });
});
