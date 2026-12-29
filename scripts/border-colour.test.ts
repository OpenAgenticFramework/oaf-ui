// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { findings, tokenDefinitions } from "./border-colour-policy";

const TOKENS = `
:root {
  --oaf-ref-gray-450: #6b6b6b;
  --oaf-color-border: var(--oaf-ref-gray-450);
  --oaf-color-border-strong: var(--oaf-ref-gray-450);
  --oaf-color-bg-surface: #fff;
  --oaf-color-fg: #111;
  --oaf-color-accent: #06f;
  --oaf-color-focus: var(--oaf-color-accent);
  --oaf-color-danger: #c00;
  --oaf-color-danger-border: color-mix(in srgb, var(--oaf-color-danger) 40%, var(--oaf-color-bg-surface));
  --oaf-input-border: var(--oaf-color-border-strong);
  --oaf-field-error-border: var(--oaf-color-fg);
  --oaf-shadow-popover: 0 4px 12px rgb(0 0 0 / 0.2);
  --oaf-two-faced: var(--oaf-color-border);
}
@media (prefers-contrast: more) {
  :root { --oaf-two-faced: var(--oaf-color-danger); }
}
`;
const defs = tokenDefinitions(TOKENS);
const at = (css: string, file = "src/screens/x/x.css") => findings(file, css, defs).map((f) => `${f.line} ${f.property}: ${f.value}`);

describe("check:border-colour", () => {
  test("neutral lines, no line, and system colours pass", () => {
    expect(at(".a { border: 1px solid var(--oaf-color-border); }")).toEqual([]);
    expect(at(".a { border-block-end: var(--oaf-border-width) solid var(--oaf-color-border-strong); }")).toEqual([]);
    expect(at(".a { border: 1px solid var(--oaf-input-border); border-color: transparent; outline: none; }")).toEqual([]);
    expect(at(".a[aria-invalid] { border-width: 2px; border-color: var(--oaf-field-error-border); }")).toEqual([]);
    expect(at("@media (forced-colors: active) { .a { outline: 2px solid Highlight; border-color: CanvasText; } }")).toEqual([]);
    expect(at(".a { border-radius: 4px; border-width: 2px; border-style: dashed; outline-offset: 2px; }")).toEqual([]);
  });

  test("the focus ring stays: the focus token on a ring anywhere, any line inside a focus selector", () => {
    expect(at(".a:focus-visible { outline: 2px solid var(--oaf-color-focus); }")).toEqual([]);
    expect(at(".a[data-active] { outline: var(--oaf-focus-ring-width) solid var(--oaf-color-focus); }")).toEqual([]);
    expect(at(".a:focus-within { outline: 2px solid var(--oaf-color-accent); }")).toEqual([]);
    expect(at(".h:has(.r:focus-visible) { outline: 2px solid var(--oaf-color-focus); border-color: var(--oaf-color-accent); }")).toEqual([]);
    expect(at(".a:focus-visible, .b:focus-visible > .c { border-color: var(--oaf-color-focus); }")).toEqual([]);
  });

  test("a focus exemption holds only where the focused element draws it", () => {
    // Not focused: under :not(), or a sibling after the focused one.
    expect(at(".v:not(:focus) { outline: 2px solid var(--oaf-color-accent); }")).toEqual(["1 outline: 2px solid var(--oaf-color-accent)"]);
    expect(at(".w:focus ~ .x { border-color: var(--oaf-color-accent); }")).toEqual(["1 border-color: var(--oaf-color-accent)"]);
    expect(at(".w:focus-visible + .x { outline: 1px solid var(--oaf-color-accent); }")).toEqual(["1 outline: 1px solid var(--oaf-color-accent)"]);
    // A list is a focus selector only if every part is.
    expect(at(".a:focus-visible, .b { outline: 1px solid var(--oaf-color-accent); }")).toEqual(["1 outline: 1px solid var(--oaf-color-accent)"]);
    // The focus token is a ring's colour, not a border's, outside a focus selector.
    expect(at(".a[data-open] { border-color: var(--oaf-color-focus); }")).toEqual(["1 border-color: var(--oaf-color-focus)"]);
  });

  test("currentColor, border-image and -webkit- lines are read too", () => {
    expect(at(".a { color: var(--oaf-color-danger); border: 1px solid currentColor; }")).toEqual(["1 border: 1px solid currentColor"]);
    expect(at(".a { border-image: linear-gradient(var(--oaf-color-accent), transparent) 1; }")).toEqual(["1 border-image: linear-gradient(var(--oaf-color-accent), transparent) 1"]);
    expect(at(".a { -webkit-box-shadow: inset 3px 0 0 var(--oaf-color-danger); }")).toEqual(["1 box-shadow: inset 3px 0 0 var(--oaf-color-danger)"]);
    expect(at(".a { border-image-source: linear-gradient(var(--oaf-color-border), transparent); }")).toEqual([]);
    // A diagram shape's stroke follows its colour, which is checked on its own.
    expect(at(".oaf-shape__halo path { stroke: currentColor; }")).toEqual([]);
  });

  test("elevation shadows pass; a coloured inset bar or ring fails", () => {
    expect(at(".a { box-shadow: var(--oaf-shadow-popover); }")).toEqual([]);
    expect(at('.oaf-current[aria-current="true"] {\n  box-shadow: inset 3px 0 0 var(--oaf-color-accent);\n}')).toEqual([
      "2 box-shadow: inset 3px 0 0 var(--oaf-color-accent)",
    ]);
  });

  test("a coloured border, edge or outline fails, with its line", () => {
    expect(at(".a {\n  border: 1px solid var(--oaf-color-danger-border);\n}")).toEqual(["2 border: 1px solid var(--oaf-color-danger-border)"]);
    expect(at(".a[data-open] { border-color: var(--oaf-color-accent); }")).toEqual(["1 border-color: var(--oaf-color-accent)"]);
    expect(at(".a { border-inline-start: 4px solid var(--oaf-color-danger); }")).toEqual(["1 border-inline-start: 4px solid var(--oaf-color-danger)"]);
    expect(at(".a { outline: 2px solid var(--oaf-color-accent); }")).toEqual(["1 outline: 2px solid var(--oaf-color-accent)"]);
    expect(at(".a { border-left-color: red; }")).toEqual(["1 border-left-color: red"]);
  });

  test("a token is neutral only if every mode keeps it neutral", () => {
    expect(at(".a { border: 1px solid var(--oaf-two-faced); }")).toEqual(["1 border: 1px solid var(--oaf-two-faced)"]);
  });

  test("a token set in the same file is followed", () => {
    expect(at(".a { --tone: var(--oaf-color-danger); }\n.b { border: 1px solid var(--tone); }")).toEqual(["2 border: 1px solid var(--tone)"]);
    expect(at(".a { --line: var(--oaf-color-border); }\n.b { border: 1px solid var(--line); }")).toEqual([]);
  });

  test("a side stripe drawn as a pseudo-element fails; a wide bar segment does not", () => {
    const stripe = ".n::before {\n  content: \"\";\n  position: absolute;\n  inset-block: 0;\n  inset-inline-start: 0;\n  width: 3px;\n  background: var(--oaf-color-danger);\n}";
    expect(at(stripe)).toEqual(["7 stripe or bar: var(--oaf-color-danger)"]);
    expect(at(stripe.replace("3px", "var(--oaf-feedback-stripe-width)"))).toEqual(["7 stripe or bar: var(--oaf-color-danger)"]);
    expect(at(stripe.replace("3px", "30%"))).toEqual([]);
    expect(at(stripe.replace("var(--oaf-color-danger)", "var(--oaf-color-border)"))).toEqual([]);
    // The open tab's bar under it.
    const bar = ".t::after { content: \"\"; position: absolute; inset-inline: 0; inset-block-end: 0; height: var(--oaf-border-width-strong); background: var(--oaf-color-accent); }";
    expect(at(bar)).toEqual(["1 stripe or bar: var(--oaf-color-accent)"]);
    expect(at(bar.replace("var(--oaf-color-accent)", "var(--oaf-color-fg)"))).toEqual([]);
  });

  test("a stripe is found however its edges, width or fill are written", () => {
    expect(at(".n::before { inset: 0 auto 0 0; width: 3px; background: var(--oaf-color-danger); }")).toEqual(["1 stripe or bar: var(--oaf-color-danger)"]);
    expect(at(".n::before { top: 0; bottom: 0; right: 0; width: 0.25rem; background-color: var(--oaf-color-accent); }")).toEqual(["1 stripe or bar: var(--oaf-color-accent)"]);
    expect(at(".n::after { inset: auto 0 0; height: 2px; background-image: linear-gradient(to right, var(--oaf-color-accent), var(--oaf-color-danger)); }")).toEqual([
      "1 stripe or bar: linear-gradient(to right, var(--oaf-color-accent), var(--oaf-color-danger))",
    ]);
    expect(at(".n::after { inset: auto 0 0; height: 2px; background-image: linear-gradient(to right, var(--oaf-color-border), transparent); }")).toEqual([]);
    // A wide panel or a full overlay is not a stripe.
    expect(at(".n::before { inset: 0; background: var(--oaf-color-accent); }")).toEqual([]);
    expect(at(".n::before { inset: 0 auto 0 0; width: 2rem; background: var(--oaf-color-accent); }")).toEqual([]);
  });

  test("comments are not declarations", () => {
    expect(at("/* border: 1px solid var(--oaf-color-danger); */ .a { color: red; }")).toEqual([]);
  });

  test("a diagram node's shape is its border: its stroke and colour are neutral or the focus ring", () => {
    expect(at('.oaf-shape[data-tone="failed"] { color: var(--oaf-color-danger); }')).toEqual(["1 color: var(--oaf-color-danger)"]);
    expect(at(".oaf-shape__ring { fill: none; stroke: var(--oaf-color-accent); }")).toEqual(["1 stroke: var(--oaf-color-accent)"]);
    expect(at(".oaf-shape { color: var(--oaf-color-border-strong); }\n.oaf-shape__focus { stroke: var(--oaf-color-focus); }")).toEqual([]);
    // An edge is not a border: its colour stays.
    expect(at('.oaf-ad__line[data-run="failed"] { stroke: var(--oaf-color-danger); }')).toEqual([]);
  });

  test("a status ring draws neutral", () => {
    expect(at(".fb-ring-once::after { border: 2px solid var(--oaf-color-danger); }")).toEqual(["1 border: 2px solid var(--oaf-color-danger)"]);
    expect(at(".fb-ring-once::after { border: 2px solid var(--oaf-color-border-strong); }")).toEqual([]);
  });


  test("every stylesheet in src passes today", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = join(dir, e.name).replace(/\\/g, "/");
        return e.isDirectory() ? walk(p) : p.endsWith(".css") ? [p] : [];
      });
    const files = walk("src");
    expect(files.length).toBeGreaterThan(10);
    const real = tokenDefinitions(readFileSync("src/ds/tokens.css", "utf8"));
    expect(files.flatMap((f) => findings(f, readFileSync(f, "utf8"), real))).toEqual([]);
  });
});
