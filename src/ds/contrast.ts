// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Token contrast (ADR 0007 point 7; ADR 0008 point 6). Used by `pnpm check:contrast` and by the unit
 * test, so the two cannot disagree. Pairs name tokens without the `--oaf-` prefix.
 */

export type Theme = "light" | "dark";
export type Pair = readonly [foreground: string, background: string];

export const RUN_NODE_STATES = ["waiting", "running", "done", "failed", "skipped", "waiting_for_person"] as const;

const SURFACES = ["page", "surface", "surface-muted"] as const;

/** Text on a background: WCAG 2.2 AA 1.4.3, at least 4.5:1. */
export const TEXT_PAIRS: Pair[] = [
  ...SURFACES.flatMap((bg) => [["fg", bg] as const, ["fg-muted", bg] as const]),
  ["fg", "canvas"],
  ["fg-muted", "canvas"],
  ["accent", "surface"], // links
  ["accent", "page"],
  ["danger", "surface"],
  ["danger", "page"],
  ["accent-fg", "accent"],
  ["accent-fg", "accent-hover"],
  ["fg", "accent-subtle"],
  ["danger-fg", "danger"],
  ["danger-fg", "danger-hover"],
  ...RUN_NODE_STATES.map((s) => [`status-${s}-fg`, `status-${s}-bg`] as const),
];

/**
 * Non-text: WCAG 2.2 1.4.11, at least 3:1 — control borders, focus rings, all six node-state borders
 * and the edge colours used for states, against every surface they are drawn on.
 */
export const NON_TEXT_PAIRS: Pair[] = [
  ...SURFACES.map((bg) => ["border-strong", bg] as const),
  ...[...SURFACES, "canvas"].map((bg) => ["focus", bg] as const),
  ["accent", "surface"], // a filled button against the card it sits on
  ["accent", "page"],
  // The edit canvas (ADR 0008 point 6): edges, ports and node borders, a selected node or edge, and a
  // node with a problem, against the canvas they are drawn on; ports also against the node card.
  ["border-strong", "canvas"],
  ["accent", "canvas"],
  ["danger", "canvas"],
  ...RUN_NODE_STATES.flatMap((s) =>
    (["page", "surface", "canvas", `status-${s}-bg`] as const).map((bg) => [`status-${s}`, bg] as const),
  ),
];

export type TokenSets = Record<Theme, Record<string, string>>;

/** Reads the `--oaf-*` values of `:root` (light) and `.dark` (dark, falling back to light). */
export function parseTokens(css: string): TokenSets {
  const block = (selector: string): Record<string, string> => {
    const re = new RegExp(`(^|\\n)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`);
    const body = re.exec(css)?.[2] ?? "";
    const out: Record<string, string> = {};
    for (const m of body.matchAll(/--oaf-([\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
    return out;
  };
  const light = block(":root");
  return { light, dark: { ...light, ...block(".dark") } };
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
