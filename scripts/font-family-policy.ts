// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The rule behind `pnpm check:font-family` (TOKENS.md "Display face" and "Body face"): a font name is written in two
 * files only, `src/ds/tokens.css` (the family tokens) and `src/ds/fonts/fonts.css` (the `@font-face` rules). Every
 * other stylesheet reads a family token or inherits, so changing a face stays one line. The lint rule
 * `oaf/no-raw-font-family` holds the same line in TypeScript.
 */

/** The two files that may name a font. Paths are relative to the repository root, with forward slashes. */
export const FONT_FILES = ["src/ds/tokens.css", "src/ds/fonts/fonts.css"] as const;

const TOKEN = String.raw`var\(--oaf-font-family-[a-z]+\)`;
/** A `font-family` value another stylesheet may use. */
const ALLOWED_FAMILY = new RegExp(String.raw`^(?:${TOKEN}|inherit)$`);
/** A `font` shorthand another stylesheet may use: `inherit`, or sizes that end on one family token. */
const ALLOWED_SHORTHAND = new RegExp(String.raw`^(?:inherit|[^,"']*\s${TOKEN})$`);
/** A declaration: `font-family` or the `font` shorthand, up to the end of its value. */
const DECLARATION = /(?<![\w-])(font-family|font)\s*:\s*([^;{}]*)/g;

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly property: string;
  readonly value: string;
}

/** Comments become spaces of the same length, so line numbers still match the file. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
}

/** Every font declaration in one stylesheet that names a font instead of reading a token. */
export function findings(file: string, css: string): Finding[] {
  if ((FONT_FILES as readonly string[]).includes(file)) return [];
  const text = stripComments(css);
  const out: Finding[] = [];
  for (const m of text.matchAll(DECLARATION)) {
    const property = m[1];
    const value = m[2].replace(/!important\s*$/, "").replace(/\s+/g, " ").trim();
    // `font:` inside a selector such as `a:font` cannot occur in CSS; a value with nothing in it is not a declaration.
    if (!value) continue;
    const allowed = property === "font" ? ALLOWED_SHORTHAND : ALLOWED_FAMILY;
    if (allowed.test(value)) continue;
    out.push({ file, line: text.slice(0, m.index).split("\n").length, property, value });
  }
  return out;
}
