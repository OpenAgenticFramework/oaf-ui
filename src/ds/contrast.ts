// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Token contrast (ADR 0007 point 7; ADR 0008 point 6). Used by `pnpm check:contrast` and by the unit
 * test, so the two cannot disagree. Pairs name tokens without the `--oaf-` prefix (`color-fg`,
 * `run-status-failed-icon`). A pair that is not listed here is not an allowed pairing (src/ds/TOKENS.md).
 */

export type Theme = "light" | "dark";
export type Pair = readonly [foreground: string, background: string];

/** The node states of a workflow run (StatusBadge, the run canvas). */
export const RUN_NODE_STATES = ["waiting", "running", "done", "failed", "skipped", "waiting_for_person"] as const;

/** The run-status token each node state is drawn with (index.css maps `status-<node>` onto these). */
export const NODE_STATE_RUN_STATUS: Record<(typeof RUN_NODE_STATES)[number], string> = {
  waiting: "queued",
  running: "running",
  done: "succeeded",
  failed: "failed",
  skipped: "skipped",
  waiting_for_person: "waiting",
};

/** The run states of the API (TOKENS.md §5), plus `skipped` for nodes. */
export const RUN_STATUSES = ["queued", "starting", "running", "waiting", "succeeded", "failed", "cancelled", "timed-out", "skipped"] as const;

const FEEDBACK = ["success", "warning", "danger", "info"] as const;
/** The agent avatar hues (`--oaf-avatar-0-*` … in tokens.css; `ROBOT_HUES` in avatar/robot.ts). */
export const AVATAR_HUES = 8;
const c = (name: string) => `color-${name}`;
const on = (fg: string, bgs: readonly string[]): Pair[] => bgs.map((bg) => [fg, bg] as const);

const BASE_SURFACES = ["bg-page", "bg-surface", "bg-subtle"].map(c);
const FEEDBACK_FILLS = FEEDBACK.map((f) => c(`${f}-bg`));

/** Text on a background: WCAG 2.2 AA 1.4.3, at least 4.5:1. */
export const TEXT_PAIRS: Pair[] = [
  ...on(c("fg"), [...BASE_SURFACES, ...["bg-hover", "bg-active", "bg-inset", "bg-selected", "bg-canvas"].map(c), ...FEEDBACK_FILLS]),
  ...on(c("fg-muted"), [...BASE_SURFACES, ...["bg-hover", "bg-inset", "bg-selected", "bg-canvas"].map(c), ...FEEDBACK_FILLS]),
  ...on(c("fg-subtle"), [...BASE_SURFACES, c("bg-canvas")]),
  // Inverted chip and tooltip: page or surface colour on an fg fill.
  [c("bg-surface"), c("fg")],
  [c("bg-page"), c("fg")],
  ...on(c("accent"), [...BASE_SURFACES, c("bg-selected")]), // links, the current item
  ...on(c("fg-on-accent"), [c("accent"), c("accent-hover")]),
  ...on(c("fg-on-danger"), [c("danger"), c("danger-hover")]),
  ...FEEDBACK.flatMap((f) => on(c(f), [...BASE_SURFACES, c(`${f}-bg`)])),
  ...RUN_STATUSES.map((s) => [`run-status-${s}-fg`, `run-status-${s}-bg`] as const),
];

/**
 * Non-text: WCAG 2.2 1.4.11, at least 3:1 — control borders, focus rings, status icons and lines, and
 * the diagram's edges, against every surface they are drawn on.
 */
export const NON_TEXT_PAIRS: Pair[] = [
  ...on(c("border-strong"), [...BASE_SURFACES, c("bg-hover"), c("bg-inset"), c("bg-canvas")]),
  ["input-border", c("bg-surface")],
  ...on(c("accent"), [...BASE_SURFACES, c("bg-hover"), c("bg-canvas")]), // a filled button against its ground
  ...on(c("focus"), [...BASE_SURFACES, ...["bg-hover", "bg-inset", "bg-selected", "bg-canvas"].map(c)]),
  ...FEEDBACK.flatMap((f) => on(c(f), [c("bg-page"), c("bg-surface"), c(`${f}-bg`)])),
  [c("danger"), c("bg-canvas")], // a node with a problem
  ...RUN_STATUSES.flatMap((s) =>
    on(`run-status-${s}-icon`, [`run-status-${s}-bg`, c("bg-page"), c("bg-surface"), c("bg-canvas")]),
  ),
  // The diagram and the edit canvas (ADR 0008 point 6): edges, ports and node borders against the
  // canvas and the surfaces a diagram is drawn on.
  ...["diagram-link-color", "diagram-edge-color-dim", "diagram-edge-color-active", "diagram-edge-color-failed", "diagram-edge-color-passed"].flatMap(
    (t) => on(t, [c("bg-canvas"), c("bg-page"), c("bg-surface")]),
  ),
  ...on("composer-border-draft", [c("bg-page"), c("bg-surface")]),
  [c("qr-dark"), c("qr-light")],
  // Agent avatars (AgentRobotAvatar): each robot against its own tile and, where a row is hovered or
  // chosen, against the surfaces around it.
  ...Array.from({ length: AVATAR_HUES }, (_, n) =>
    on(`avatar-${n}-ink`, [`avatar-${n}-tint`, ...BASE_SURFACES, c("bg-hover"), c("bg-selected"), c("bg-canvas")]),
  ).flat(),
];

export type TokenSets = Record<Theme, Record<string, string>>;

/** Drops `@media { ... }` and other at-rule blocks, keeping only top-level rules. */
function topLevelRules(css: string): { selectors: string[]; body: string }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: { selectors: string[]; body: string }[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const prelude = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") depth--;
      j++;
    }
    if (!prelude.startsWith("@")) rules.push({ selectors: prelude.split(",").map((s) => s.trim()), body: text.slice(open + 1, j - 1) });
    i = j;
  }
  return rules;
}

/**
 * Reads the `--oaf-*` declarations of `:root` (light) and of `:root` plus `.dark` (dark: the root
 * element carries the class), in source order, and resolves each to its final value: `var()` chains
 * followed and `color-mix(in srgb, …)` computed, so colours come out as #rrggbb.
 */
export function parseTokens(css: string): TokenSets {
  const rules = topLevelRules(css);
  const collect = (selectors: string[]) => {
    const raw: Record<string, string> = {};
    for (const rule of rules) {
      if (!rule.selectors.some((s) => selectors.includes(s))) continue;
      for (const m of rule.body.matchAll(/--oaf-([\w-]+)\s*:\s*([^;]+);/g)) raw[m[1]] = m[2].trim();
    }
    return resolveAll(raw);
  };
  return { light: collect([":root"]), dark: collect([":root", ".dark"]) };
}

function resolveAll(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const resolve = (name: string, seen: string[]): string => {
    if (name in out) return out[name];
    if (seen.includes(name)) throw new Error(`token cycle: ${[...seen, name].join(" -> ")}`);
    const v = raw[name];
    if (v === undefined) throw new Error(`token --oaf-${name} is not defined`);
    const value = evaluate(v, (n) => resolve(n, [...seen, name]));
    out[name] = value;
    return value;
  };
  for (const name of Object.keys(raw)) resolve(name, []);
  return out;
}

function evaluate(value: string, lookup: (name: string) => string): string {
  let v = value;
  // Innermost var() first, so nested fallbacks and color-mix arguments resolve.
  for (let guard = 0; /var\(/.test(v) && guard < 100; guard++)
    v = v.replace(/var\(\s*--oaf-([\w-]+)\s*(?:,[^()]*)?\)/g, (_, n: string) => lookup(n));
  return v.replace(/color-mix\(\s*in srgb\s*,\s*(#[0-9a-f]{6})\s+([\d.]+)%\s*,\s*(#[0-9a-f]{6})\s*\)/gi, (_, a: string, p: string, b: string) =>
    mixSrgb(a, b, Number(p) / 100),
  );
}

/** CSS `color-mix(in srgb, a p, b)`: a per-channel mix of the gamma-encoded values. */
export function mixSrgb(a: string, b: string, p: number): string {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return `#${x.map((ch, i) => Math.round(ch * p + y[i] * (1 - p)).toString(16).padStart(2, "0")).join("")}`;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export interface PairResult {
  theme: Theme;
  kind: "text" | "non-text";
  fg: string;
  bg: string;
  ratio: number;
  min: number;
  ok: boolean;
}

export function checkContrast(tokens: TokenSets): PairResult[] {
  const results: PairResult[] = [];
  for (const theme of ["light", "dark"] as const) {
    const set = tokens[theme];
    const value = (name: string) => {
      const v = set[name];
      if (!v) throw new Error(`token --oaf-${name} is not defined for ${theme}`);
      return v;
    };
    for (const [kind, pairs, min] of [
      ["text", TEXT_PAIRS, 4.5],
      ["non-text", NON_TEXT_PAIRS, 3],
    ] as const) {
      for (const [fg, bg] of pairs) {
        const ratio = contrastRatio(value(fg), value(bg));
        results.push({ theme, kind, fg, bg, ratio, min, ok: ratio >= min });
      }
    }
  }
  return results;
}
