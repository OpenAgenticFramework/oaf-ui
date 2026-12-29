// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { compile } from "tailwindcss";
import { describe, expect, test } from "vitest";
import { findings, FONT_FILES } from "./font-family-policy";

const at = (css: string, file = "src/screens/x/x.css") => findings(file, css).map((f) => `${f.line} ${f.property}: ${f.value}`);

describe("check:font-family", () => {
  test("a family token or inherit passes", () => {
    expect(at(".a { font-family: var(--oaf-font-family-display); }")).toEqual([]);
    expect(at(".a { font-family: inherit; }\n.b { font: inherit; }")).toEqual([]);
    expect(at(".a { font-family: var(--oaf-font-family-mono) !important; }")).toEqual([]);
    expect(at(".a { font: 600 1rem/1.25 var(--oaf-font-family-sans); }")).toEqual([]);
  });

  test("a font name fails, with its line", () => {
    expect(at(".a {\n  font-family: \"IBM Plex Sans\", sans-serif;\n}")).toEqual(['2 font-family: "IBM Plex Sans", sans-serif']);
    expect(at(".a { font-family: system-ui }")).toEqual(["1 font-family: system-ui"]);
    expect(at(".a { font: 600 1rem Arial; }")).toEqual(["1 font: 600 1rem Arial"]);
    expect(at(".a { font: 600 1rem Arial, var(--oaf-font-family-sans); }")).toEqual(["1 font: 600 1rem Arial, var(--oaf-font-family-sans)"]);
    expect(at(".a { font-family: var(--my-font); }")).toEqual(["1 font-family: var(--my-font)"]);
  });

  test("other font properties and comments are not declarations", () => {
    expect(at(".a { font-size: 1rem; font-weight: 600; font-display: swap; }")).toEqual([]);
    expect(at("/* font-family: Arial; */ .a { color: red; }")).toEqual([]);
  });

  test("the token file and the font-face file may name fonts", () => {
    for (const file of FONT_FILES) expect(at('.a { font-family: "IBM Plex Sans"; }', file)).toEqual([]);
  });

  test("every stylesheet in src passes today", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = join(dir, e.name).replace(/\\/g, "/");
        return e.isDirectory() ? walk(p) : p.endsWith(".css") ? [p] : [];
      });
    const files = walk("src");
    expect(files.length).toBeGreaterThan(10);
    expect(files.flatMap((f) => findings(f, readFileSync(f, "utf8")))).toEqual([]);
  });

  test("Tailwind has only the token families: font-serif yields no CSS", async () => {
    // index.css resets Tailwind's font namespace (`--font-*: initial`), so a default stack such as font-serif cannot
    // bypass the guard from a class name.
    const packages: Record<string, string> = {
      tailwindcss: "node_modules/tailwindcss/index.css",
      "tw-animate-css": "node_modules/tw-animate-css/dist/tw-animate.css",
    };
    const compiler = await compile(readFileSync("src/index.css", "utf8"), {
      base: resolve("src"),
      loadStylesheet: async (id: string, base: string) => {
        const path = id.startsWith(".") ? resolve(base, id) : resolve(packages[id]);
        return { path, base: dirname(path), content: readFileSync(path, "utf8") };
      },
    });
    const css = compiler.build(["font-serif", "font-sans", "font-display", "font-mono"]);
    expect(css).not.toMatch(/\.font-serif\b/);
    expect(css).not.toContain("--font-serif");
    for (const family of ["sans", "display", "mono"]) expect(css, family).toMatch(new RegExp(`\\.font-${family}\\s*\\{`));
  });
});
