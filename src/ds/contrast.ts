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
  waiting: "pending",
  running: "running",
  done: "succeeded",
  failed: "failed",
  skipped: "skipped",
  waiting_for_person: "waiting",
};

/** The run states of the API (TOKENS.md §5), plus `pending` (a step not reached yet) and `skipped` for nodes. */
export const RUN_STATUSES = ["queued", "starting", "running", "waiting", "succeeded", "failed", "cancelled", "timed-out", "pending", "skipped"] as const;

const FEEDBACK = ["success", "warning", "danger", "info"] as const;
/** The agent avatar hues (`--oaf-avatar-0-*` … in tokens.css; `ROBOT_HUES` in avatar/robot.ts). */
export const AVATAR_HUES = 8;
const c = (name: string) => `color-${name}`;
const on = (fg: string, bgs: readonly string[]): Pair[] => bgs.map((bg) => [fg, bg] as const);

const BASE_SURFACES = ["bg-page", "bg-surface", "bg-subtle"].map(c);
const FEEDBACK_FILLS = FEEDBACK.map((f) => c(`${f}-bg`));

/** The feedback-state roles of src/ds/feedback.css: activity (busy for you) and Needs you (a person must act). */
const ROLES = ["activity", "needs-you"] as const;
const ROLE_FILLS = ROLES.map((r) => c(`${r}-bg`));
/** Aliases of the tones (empty = info, blocked and offline = warning, online = success), each with its tint. */
const ALIASES = ["empty", "blocked", "offline", "online"] as const;
/** Every tone a banner or toast icon is drawn in (banners and toasts have no stripe: TOKENS.md "No coloured borders"). */
const TONE_ICONS = [...FEEDBACK, ...ROLES, ...ALIASES] as const;

/**
 * The floating layer's material (tokens.css `--oaf-material-*`) is a tint at `material-opacity` over a blurred
 * backdrop. Blur and saturation keep every channel of the backdrop between 0 and 255, so the composite always lies
 * between the tint over pure black and the tint over pure white: those two grounds are the worst case, and
 * `withMaterialGrounds` adds them (at rest and hovered) as computed tokens.
 */
export const MATERIAL_GROUNDS = ["material-over-white", "material-over-black", "material-hover-over-white", "material-hover-over-black"] as const;

/** Tones whose words may sit on the material (save state, Working, a lock, a link), besides fg and fg-muted. */
export const MATERIAL_WORDS = ["success", "warning", "danger", "activity", "offline", "blocked", "accent"] as const;

/** Text on a background: WCAG 2.2 AA 1.4.3, at least 4.5:1. */
export const TEXT_PAIRS: Pair[] = [
  ...on(c("fg"), [...BASE_SURFACES, ...["bg-hover", "bg-active", "bg-inset", "bg-selected", "bg-canvas"].map(c), ...FEEDBACK_FILLS, ...ROLE_FILLS]),
  // fg-muted on bg-active: a card that is one control (a template card) keeps its secondary words while pressed.
  ...on(c("fg-muted"), [...BASE_SURFACES, ...["bg-hover", "bg-active", "bg-inset", "bg-selected", "bg-canvas"].map(c), ...FEEDBACK_FILLS, ...ROLE_FILLS]),
  ...on(c("fg-subtle"), [...BASE_SURFACES, c("bg-canvas")]),
  // Inverted chip and tooltip: page or surface colour on an fg fill.
  [c("bg-surface"), c("fg")],
  [c("bg-page"), c("fg")],
  ...on(c("accent"), [...BASE_SURFACES, c("bg-selected")]), // links, the current item
  // A card's title link or button while its card is hovered, focused (bg-hover) or pressed (bg-active): LinkCard,
  // the template card.
  ...on(c("accent"), [c("bg-hover"), c("bg-active")]),
  ...on(c("fg-on-accent"), [c("accent"), c("accent-hover")]),
  ...on(c("fg-on-danger"), [c("danger"), c("danger-hover")]),
  ...FEEDBACK.flatMap((f) => on(c(f), [...BASE_SURFACES, c(`${f}-bg`)])),
  ...RUN_STATUSES.map((s) => [`run-status-${s}-fg`, `run-status-${s}-bg`] as const),
  // Activity and Needs you words (the gerund, "Needs you") on the grounds and on their own tint.
  ...ROLES.flatMap((r) => on(c(r), [...BASE_SURFACES, c(`${r}-bg`)])),
  // The solid Needs you badge: its label on the fill.
  [c("fg-on-needs-you"), c("needs-you")],
  ["run-status-waiting-on-fill", "run-status-waiting-fill"],
  // Blocked, offline, back online and empty say so in words on the grounds and on their tint.
  ...ALIASES.flatMap((a) => on(c(a), [...BASE_SURFACES, c(`${a}-bg`)])),
  // A field's error message.
  ...on("field-error-color", BASE_SURFACES),
  // The material: labels and ghost buttons (fg) over its worst grounds; secondary words (fg-muted) only at rest
  // (a hovered ribbon or Menu button draws fg-muted icons, never fg-muted words).
  ...on(c("fg"), MATERIAL_GROUNDS),
  ...on(c("fg-muted"), MATERIAL_GROUNDS.filter((g) => !g.includes("hover"))),
  // Status words a view draws straight on the material, at rest (the bottom sheet's peek holds the panel header's
  // `below` row: save state, assistant working), and the accent link on the canvas tools island.
  ...MATERIAL_WORDS.flatMap((w) => on(c(w), MATERIAL_GROUNDS.filter((g) => !g.includes("hover")))),
];

/**
 * Non-text: WCAG 2.2 1.4.11, at least 3:1 — control borders, focus rings, status icons and lines, and
 * the diagram's edges, against every surface they are drawn on.
 */
export const NON_TEXT_PAIRS: Pair[] = [
  ...on(c("border-strong"), [...BASE_SURFACES, c("bg-hover"), c("bg-inset"), c("bg-selected"), c("bg-canvas")]),
  ["input-border", c("bg-surface")],
  ...on(c("accent"), [...BASE_SURFACES, c("bg-hover"), c("bg-canvas")]), // a filled button against its ground
  ...on(c("focus"), [...BASE_SURFACES, ...["bg-hover", "bg-active", "bg-inset", "bg-selected", "bg-canvas"].map(c)]),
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
  // The flow trio's container line, on the card at rest and hovered and on its own fill.
  ...on("flow-trio-border-color", [c("bg-surface"), c("bg-hover"), c("bg-subtle")]),
  [c("qr-dark"), c("qr-light")],
  // The material: its icons (fg, fg-muted) and the focus ring over its worst grounds. Its hairline is decorative.
  ...on(c("fg"), MATERIAL_GROUNDS),
  ...on(c("fg-muted"), MATERIAL_GROUNDS),
  ...on(c("focus"), MATERIAL_GROUNDS),
  // Feedback (src/ds/feedback.css): the activity spinner, bar and dots, on every ground and on its track.
  ...on(c("activity"), [...BASE_SURFACES, c("bg-canvas"), c("activity-bg"), "activity-track"]),
  // The working ring's darker head on its neutral track, and the attention ring on every ground.
  ...on("activity-sheen", ["activity-ring-track"]),
  ...on("attention-ring-color", [...BASE_SURFACES, c("bg-canvas")]),
  // Needs you: its icon and ring, and the solid fill's edge against the ground it sits on.
  ...on(c("needs-you"), [...BASE_SURFACES, c("bg-canvas"), c("needs-you-bg")]),
  ...on("run-status-waiting-fill", [...BASE_SURFACES, c("bg-canvas")]),
  ...on("run-status-waiting-ring", [...BASE_SURFACES, c("bg-canvas")]),
  ...on("canvas-node-ring-needs-you", [c("bg-canvas"), c("bg-page"), c("bg-surface")]),
  // The tone icon of a banner (on its tint) or a toast (on the surface or its tile), wherever it is drawn.
  ...TONE_ICONS.flatMap((t) => on(c(t), [...BASE_SURFACES, c("bg-canvas"), c(`${t}-bg`)])),
  // A blocked control's lock icon on the disabled fill.
  [c("blocked"), c("bg-disabled")],
  // A field's invalid edge (neutral ink) and error icon.
  ...on("field-error-border", [...BASE_SURFACES]),
  // Illustrations (src/ds/illustration): each drawing's tint (white-grey, electric blue, Needs you teal) on its
  // own solid panel. Decorative, but drawn to the non-text minimum anyway; full ink with increased contrast.
  ...on("illustration-line", ["illustration-panel"]),
  ...on("illustration-blue", ["illustration-panel"]),
  ...on("illustration-teal", ["illustration-panel"]),
  // Agent avatars (AgentRobotAvatar): each robot against its own tile and, where a row is hovered or
  // chosen, against the surfaces around it.
  ...Array.from({ length: AVATAR_HUES }, (_, n) =>
    on(`avatar-${n}-ink`, [`avatar-${n}-tint`, ...BASE_SURFACES, c("bg-hover"), c("bg-selected"), c("bg-canvas")]),
  ).flat(),
];

/**
 * Increased contrast only: fills that must read as different steps, not just differ (HIG `color.md` › Best
 * practices: "significantly higher amount of visual differentiation"). The page against the surface (a card or
 * panel stands out without its edge), the hover, pressed and selected fills against the grounds they are
 * drawn on, and selected against hover (so the current item does not read as a hovered one by hue alone). Not a WCAG ratio: STEP_MIN is the house minimum for the "more" variant, where the standard themes
 * sit at 1.04 to 1.05 for the page step.
 */
export const STEP_PAIRS: Pair[] = [
  [c("bg-surface"), c("bg-page")],
  ...on(c("bg-hover"), [c("bg-surface"), c("bg-page")]),
  ...on(c("bg-active"), [c("bg-surface"), c("bg-page")]),
  ...on(c("bg-selected"), [c("bg-surface"), c("bg-page"), c("bg-hover")]),
];
export const STEP_MIN = 1.15;

/**
 * Increased contrast only: the quiet fill (`bg-subtle`, the only fill of a borderless chat bubble) never sits closer
 * to the grounds around it than it does in the standard theme (1.05:1 on the page in light), so the variant never
 * flattens a shape the standard theme draws.
 */
export const SUBTLE_STEP_PAIRS: Pair[] = on(c("bg-subtle"), [c("bg-page"), c("bg-surface")]);
export const SUBTLE_STEP_MIN = 1.05;

/**
 * Increased contrast only: a tinted banner's or panel's edge is its tone, so it reads as a line (3:1) on the grounds
 * it is drawn on. The standard theme draws these edges as decorative 40% mixes.
 */
export const MORE_NON_TEXT_PAIRS: Pair[] = [...FEEDBACK, ...ROLES].flatMap((t) => on(c(`${t}-border`), BASE_SURFACES));

/**
 * Status colours that must stay apart from the accent in hue (OKLCH, at least DISTINCT_MIN_HUE degrees in both
 * themes), so a rebrand cannot silently make Working, Needs you or an outcome read as the current item.
 */
export const DISTINCT_FROM_ACCENT = ["activity", "needs-you", "success", "warning", "danger", "info"].map(c);
export const DISTINCT_MIN_HUE = 40;

export type TokenSets = Record<Theme, Record<string, string>>;

/** The contrast variants: the standard one, and the one under `@media (prefers-contrast: more)`. */
export type Contrast = "standard" | "more";
export const CONTRASTS: readonly Contrast[] = ["standard", "more"];

const INCREASED_CONTRAST = /^@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)$/;

/**
 * The rules that apply for a contrast variant, in source order: top-level rules always, and for "more" also the
 * rules inside `@media (prefers-contrast: more)` where they stand. Every other at-rule block is dropped.
 */
function rulesFor(text: string, contrast: Contrast): { selectors: string[]; body: string }[] {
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
    const body = text.slice(open + 1, j - 1);
    if (!prelude.startsWith("@")) rules.push({ selectors: prelude.split(",").map((s) => s.trim()), body });
    else if (contrast === "more" && INCREASED_CONTRAST.test(prelude)) rules.push(...rulesFor(body, contrast));
    i = j;
  }
  return rules;
}

/**
 * Reads the `--oaf-*` declarations of `:root` (light) and of `:root` plus `.dark` (dark: the root
 * element carries the class), in source order, and resolves each to its final value: `var()` chains
 * followed and `color-mix(in srgb, …)` computed, so colours come out as #rrggbb. With `contrast` "more",
 * the `@media (prefers-contrast: more)` rules count too, where they stand in the source.
 */
export function parseTokens(css: string, contrast: Contrast = "standard"): TokenSets {
  const rules = rulesFor(css.replace(/\/\*[\s\S]*?\*\//g, ""), contrast);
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

/** sRGB #rrggbb to OKLCH (Ottosson's OKLab), as [lightness 0..1, chroma, hue in degrees 0..360). */
export function oklch(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(channel);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = (Math.atan2(B, A) * 180) / Math.PI;
  return [L, Math.hypot(A, B), hue < 0 ? hue + 360 : hue];
}

/** The shorter way round the hue circle between two colours, in degrees (0..180). */
export function hueDistance(a: string, b: string): number {
  const d = Math.abs(oklch(a)[2] - oklch(b)[2]) % 360;
  return d > 180 ? 360 - d : d;
}

export interface HueResult {
  theme: Theme;
  contrast: Contrast;
  token: string;
  degrees: number;
  min: number;
  ok: boolean;
}

/** Each status colour against the accent of the same theme (DISTINCT_FROM_ACCENT). */
export function checkDistinctness(tokens: TokenSets, contrast: Contrast = "standard"): HueResult[] {
  return (["light", "dark"] as const).flatMap((theme) =>
    DISTINCT_FROM_ACCENT.map((token) => {
      const degrees = hueDistance(tokens[theme][token], tokens[theme][c("accent")]);
      return { theme, contrast, token, degrees, min: DISTINCT_MIN_HUE, ok: degrees >= DISTINCT_MIN_HUE };
    }),
  );
}

/**
 * Neutrals N1 (TOKENS.md): the `--oaf-ref-gray-*` ramp may carry a slight cool cast, never a violet one. A step fails
 * when its OKLCH chroma is above NEUTRAL_MAX_CHROMA, or when it is visibly tinted (chroma NEUTRAL_TINT_CHROMA or more)
 * with a hue inside VIOLET_HUES (lilac to magenta). Pure greys (chroma 0) and the near-white steps, whose 8-bit rounding
 * reads a hue near 264 at chroma 0.003, pass.
 */
export const NEUTRAL_MAX_CHROMA = 0.015;
export const NEUTRAL_TINT_CHROMA = 0.005;
export const VIOLET_HUES: readonly [from: number, to: number] = [265, 345];

export interface NeutralResult {
  token: string;
  value: string;
  chroma: number;
  hue: number;
  ok: boolean;
}

/** Each `ref-gray-*` token of one resolved token set against the N1 limits. */
export function checkNeutrals(set: Record<string, string>): NeutralResult[] {
  return Object.entries(set)
    .filter(([name]) => /^ref-gray-\d+$/.test(name))
    .map(([token, value]) => {
      const [, chroma, hue] = oklch(value);
      const violet = chroma >= NEUTRAL_TINT_CHROMA && hue >= VIOLET_HUES[0] && hue <= VIOLET_HUES[1];
      return { token, value, chroma, hue, ok: chroma <= NEUTRAL_MAX_CHROMA && !violet };
    });
}

/** The material's worst grounds (MATERIAL_GROUNDS) from its tints and opacity, added to one theme's tokens. */
export function withMaterialGrounds(set: Record<string, string>): Record<string, string> {
  const opacity = /^([\d.]+)%$/.exec(set["material-opacity"] ?? "");
  if (!opacity || !set["material-tint"] || !set["material-tint-hover"]) return set;
  const p = Number(opacity[1]) / 100;
  return {
    ...set,
    "material-over-white": mixSrgb(set["material-tint"], "#ffffff", p),
    "material-over-black": mixSrgb(set["material-tint"], "#000000", p),
    "material-hover-over-white": mixSrgb(set["material-tint-hover"], "#ffffff", p),
    "material-hover-over-black": mixSrgb(set["material-tint-hover"], "#000000", p),
  };
}

export interface PairResult {
  theme: Theme;
  contrast: Contrast;
  kind: "text" | "non-text" | "step";
  fg: string;
  bg: string;
  ratio: number;
  min: number;
  ok: boolean;
}

export function checkContrast(tokens: TokenSets, contrast: Contrast = "standard"): PairResult[] {
  const results: PairResult[] = [];
  for (const theme of ["light", "dark"] as const) {
    const set = withMaterialGrounds(tokens[theme]);
    const value = (name: string) => {
      const v = set[name];
      if (!v) throw new Error(`token --oaf-${name} is not defined for ${theme}`);
      return v;
    };
    const checks: [PairResult["kind"], Pair[], number][] = [
      ["text", TEXT_PAIRS, 4.5],
      ["non-text", NON_TEXT_PAIRS, 3],
    ];
    if (contrast === "more")
      checks.push(["non-text", MORE_NON_TEXT_PAIRS, 3], ["step", STEP_PAIRS, STEP_MIN], ["step", SUBTLE_STEP_PAIRS, SUBTLE_STEP_MIN]);
    for (const [kind, pairs, min] of checks) {
      for (const [fg, bg] of pairs) {
        const ratio = contrastRatio(value(fg), value(bg));
        results.push({ theme, contrast, kind, fg, bg, ratio, min, ok: ratio >= min });
      }
    }
  }
  return results;
}
