// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The rule behind `pnpm check:border-colour` (TOKENS.md "No coloured borders"): a stylesheet draws no border, outline,
 * ring (a `box-shadow`) or side stripe in a colour. A line is neutral (the grounds, the ink, the two line greys,
 * system colours for forced colours) or it is not drawn; a state is an icon and a word, on a tint when it needs one.
 * The focus ring stays: an outline, shadow or shape stroke in `--oaf-color-focus`, or any line in the focus token or the
 * accent inside a focus selector (`:focus-visible`, `:focus-within`, `:has(… :focus-visible)`; never under `:not()`
 * or before a sibling combinator, where the line is drawn on something that is not focused).
 * A diagram node's shape (`.oaf-shape`, an SVG outline) counts as its border: its `stroke` and `color` are checked too.
 * Diagram edges are not borders: their colour and flow stay.
 * The lint rule `oaf/no-colour-borders` holds the same line for class names in TypeScript.
 *
 * A colour token is resolved through every definition `tokens.css` gives it (light, dark, increased contrast): it is
 * neutral only when all of them end in a neutral token, so a token that turns into a tone in one mode still fails.
 */

/** The tokens a line may end in. */
const NEUTRAL_ROOTS = new Set([
  "--oaf-color-bg-page",
  "--oaf-color-bg-surface",
  "--oaf-color-bg-subtle",
  "--oaf-color-bg-canvas",
  "--oaf-color-bg-inset",
  "--oaf-color-fg",
  "--oaf-color-fg-muted",
  "--oaf-color-border",
  "--oaf-color-border-strong",
]);
/** The grey reference ramp is neutral by construction. */
const NEUTRAL_REF = /^--oaf-ref-gray-\d+$/;
const FOCUS = "--oaf-color-focus";
/**
 * Windows contrast themes: system colours, and the keywords that are never a tone. `currentColor` is not here: a line
 * in the text's colour is a tone whenever the text is (`color: danger; border: 1px solid currentColor`). Only a
 * diagram shape's stroke may take it, since the shape's `color` is checked as its border.
 */
const NEUTRAL_WORD =
  /^(?:transparent|inherit|initial|unset|none|canvas|canvastext|linktext|visitedtext|activetext|buttonface|buttontext|buttonborder|field|fieldtext|highlight|highlighttext|selecteditem|selecteditemtext|mark|marktext|graytext|accentcolor|accentcolortext)$/i;

/** Properties that draw a line around or along a box (a `-webkit-` prefix is read through). Widths, styles and radii are not colours. */
const LINE_PROPERTY =
  /^(?:border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|border-image(?:-source)?|outline(?:-color)?|box-shadow|column-rule(?:-color)?)$/;
/** Properties where only an outline-like focus ring is drawn: the focus token may stand there in any selector. */
const RING_PROPERTY = /^(?:outline(?:-color)?|box-shadow|stroke)$/;

/** Whether every selector in a list draws on the focused element itself (or a host that `:has()` it). */
export function focusSelector(selector: string): boolean {
  return selector.split(",").every((one) => {
    const plain = one.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
    return /:focus(?:-visible|-within)?(?![\w-])/.test(plain) && !/:focus(?:-visible|-within)?[^\s>~+,]*\s*[~+]/.test(plain);
  });
}

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly selector: string;
  readonly property: string;
  readonly value: string;
}

/** Every custom property definition in a stylesheet (all of them, across modes). */
export function tokenDefinitions(css: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of stripComments(css).matchAll(/(--[a-z0-9_-]+)\s*:\s*([^;{}]*)/gi)) {
    const list = out.get(m[1]) ?? [];
    list.push(m[2].trim());
    out.set(m[1], list);
  }
  return out;
}

/** Comments become spaces of the same length, so line numbers still match the file. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

/** The `var(--x)` names a value reads, fallbacks included, less the lengths (`--oaf-border-width`, `-offset`). */
function varsIn(value: string): string[] {
  return [...value.matchAll(/var\(\s*(--[a-z0-9_-]+)/gi)].map((m) => m[1]).filter((v) => !/-(?:width|offset|size|radius|distance)(?:-[a-z]+)?$/.test(v));
}

/** The bare colour words of a value once its `var()` calls, numbers and line keywords are taken out. */
function wordsIn(value: string): string[] {
  const bare = value
    .replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ")
    .replace(/calc\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ")
    .replace(/-?\d*\.?\d+[a-z%]*/gi, " ");
  return bare
    .split(/[\s,()]+/)
    .filter(Boolean)
    .filter((w) => !/^(?:solid|dashed|dotted|double|groove|ridge|hidden|inset|outset|medium|thin|thick|auto|!important|(?:repeating-)?(?:linear|radial|conic)-gradient|to|top|bottom|left|right|center|in|srgb|oklab|oklch)$/i.test(w));
}

/** Whether a token (with every definition it has) ends only in neutral tokens or words. */
function neutralToken(name: string, defs: Map<string, string[]>, seen = new Set<string>()): boolean {
  if (NEUTRAL_ROOTS.has(name) || NEUTRAL_REF.test(name)) return true;
  if (seen.has(name)) return false;
  seen.add(name);
  const values = defs.get(name);
  if (!values?.length) return false;
  return values.every((v) => neutralValue(v, defs, seen));
}

function neutralValue(value: string, defs: Map<string, string[]>, seen = new Set<string>()): boolean {
  if (/(?:#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\()/i.test(value)) {
    // A raw colour or a mix: neutral only if a mix reads neutral tokens only (`color-mix(in srgb, gray…, surface)`).
    if (!/^\s*color-mix\(/i.test(value)) return false;
  }
  return varsIn(value).every((v) => neutralToken(v, defs, new Set(seen))) && wordsIn(value.replace(/color-mix\(\s*in\s+[a-z-]+\s*,/gi, "(")).every((w) => NEUTRAL_WORD.test(w));
}

interface Block {
  readonly selector: string;
  readonly at: string[];
  readonly start: number;
  readonly body: string;
}

/** The innermost blocks of a stylesheet (those holding declarations), with their selector and enclosing at-rules. */
function blocks(css: string): Block[] {
  const out: Block[] = [];
  const stack: { prelude: string; start: number }[] = [];
  let last = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      stack.push({ prelude: css.slice(last, i).split(/[;}]/).pop()!.trim(), start: i + 1 });
      last = i + 1;
    } else if (ch === "}") {
      const open = stack.pop();
      if (open) {
        const body = css.slice(open.start, i);
        if (!body.includes("{")) {
          out.push({ selector: open.prelude, at: stack.map((s) => s.prelude).filter((p) => p.startsWith("@")), start: open.start, body });
        } else {
          // Declarations that sit before or after nested blocks (native nesting) still belong to this selector.
          const own = body.replace(/\{[^{}]*\}/g, (b) => b.replace(/[^\n]/g, " ")).replace(/[^;\n]*\{|\}/g, (b) => b.replace(/[^\n]/g, " "));
          out.push({ selector: open.prelude, at: stack.map((s) => s.prelude).filter((p) => p.startsWith("@")), start: open.start, body: own });
        }
      }
      last = i + 1;
    }
  }
  return out;
}

/** Every coloured line in one stylesheet. `defs` are the token definitions (tokens.css and the file itself). */
export function findings(file: string, css: string, defs: Map<string, string[]>): Finding[] {
  const text = stripComments(css);
  const local = tokenDefinitions(text);
  const all = new Map(defs);
  for (const [k, v] of local) all.set(k, [...(all.get(k) ?? []), ...v]);
  const out: Finding[] = [];
  const lineOf = (index: number) => text.slice(0, index).split("\n").length;
  for (const b of blocks(text)) {
    const focus = focusSelector(b.selector);
    const decls = [...b.body.matchAll(/(?<![\w-])([a-z-]+)\s*:\s*([^;]*)/gi)].map((m) => ({ property: m[1].toLowerCase().replace(/^-webkit-/, ""), value: m[2].trim(), index: b.start + m.index }));
    for (const d of decls) {
      // A diagram node's outline is an SVG shape: its `stroke`, and the `color` its strokes take, are its border.
      const shapeLine = /\.oaf-shape(?:__[a-z-]+|-glyph)?(?![\w-])/.test(b.selector) && (d.property === "stroke" || d.property === "color");
      if (!(LINE_PROPERTY.test(d.property) || shapeLine) || !d.value) continue;
      const vars = varsIn(d.value);
      // The focus ring: drawn in the focus token anywhere, or in the accent inside a :focus selector.
      const ok = (v: string) => (v === FOCUS && (focus || RING_PROPERTY.test(d.property))) || (focus && v === "--oaf-color-accent") || neutralToken(v, all);
      const word = (w: string) => NEUTRAL_WORD.test(w) || (shapeLine && d.property === "stroke" && /^currentcolor$/i.test(w));
      if (vars.every(ok) && wordsIn(d.value).every(word)) continue;
      // `box-shadow` carries depth too: shadow tokens are elevation, not a line.
      if (d.property === "box-shadow" && vars.length > 0 && vars.every((v) => /^--oaf-(?:shadow|material-shadow)/.test(v) || ok(v))) continue;
      out.push({ file, line: lineOf(d.index), selector: b.selector, property: d.property, value: d.value.replace(/\s+/g, " ") });
    }
    // A stripe or bar drawn as a pseudo-element: pinned along one edge (full height at the start or end, or full
    // width at the top or bottom), thin, a coloured fill or gradient. A loading bar's 30 % segment is not thin.
    if (/::?(?:before|after)\b/.test(b.selector)) {
      const get = (p: string) => decls.filter((d) => d.property === p).pop()?.value;
      const edge = edges(get);
      const zero = (v?: string) => v !== undefined && /^0(?:px|rem|%)?$/.test(v);
      const thin = (v = "") =>
        /^(?:[0-6](?:\.\d+)?px|0?\.(?:[0-3]\d*|375)rem|var\(--[a-z0-9-]*(?:stripe|edge|bar-width|border-width)[a-z0-9-]*\))$/.test(v);
      const side = zero(edge.top) && zero(edge.bottom) && (zero(edge.left) || zero(edge.right)) && thin(get("width") ?? get("inline-size"));
      const rule = zero(edge.left) && zero(edge.right) && (zero(edge.top) || zero(edge.bottom)) && thin(get("height") ?? get("block-size"));
      const fills = decls.filter((x) => x.property === "background" || x.property === "background-color" || x.property === "background-image");
      const bad = fills.find((f) => !neutralValue(f.value, all));
      if ((side || rule) && bad) out.push({ file, line: lineOf(bad.index), selector: b.selector, property: "stripe or bar", value: bad.value });
    }
  }
  return out;
}

/** A box's four edges from `inset`, `inset-block`/`inset-inline` and the single sides (logical read as physical). */
function edges(get: (p: string) => string | undefined): { top?: string; right?: string; bottom?: string; left?: string } {
  const e: { top?: string; right?: string; bottom?: string; left?: string } = {};
  const inset = get("inset")?.split(/\s+/);
  if (inset) {
    const [t, r = t, b = t, l = r] = inset;
    Object.assign(e, { top: t, right: r, bottom: b, left: l });
  }
  const block = get("inset-block")?.split(/\s+/);
  if (block) Object.assign(e, { top: block[0], bottom: block[1] ?? block[0] });
  const inline = get("inset-inline")?.split(/\s+/);
  if (inline) Object.assign(e, { left: inline[0], right: inline[1] ?? inline[0] });
  for (const [prop, side] of [["top", "top"], ["inset-block-start", "top"], ["bottom", "bottom"], ["inset-block-end", "bottom"], ["left", "left"], ["inset-inline-start", "left"], ["right", "right"], ["inset-inline-end", "right"]] as const) {
    const v = get(prop);
    if (v !== undefined) e[side] = v;
  }
  return e;
}
