// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { Input, Textarea } from "./components/input";
import { Select, SelectTrigger, SelectValue } from "./components/select";

const tokens = readFileSync("src/ds/tokens.css", "utf8");

/** The body of the first `@media <query> { ... }` block, braces balanced. */
function mediaBlock(css: string, query: string): string {
  const start = css.indexOf(`@media ${query} {`);
  expect(start, `@media ${query}`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error("unbalanced");
}

/** A primitive's value in px at the default 16 px root (`--oaf-ref-font-size-17: 1.0625rem` -> 17). */
function refPx(name: string): number {
  const m = tokens.match(new RegExp(`--oaf-ref-${name}:\\s*([0-9.]+)rem;`));
  expect(m, name).not.toBeNull();
  return Number(m![1]) * 16;
}

describe("type scale (TOKENS.md \"Type\")", () => {
  test("under 600 px the roles take the iOS default (Large) Dynamic Type sizes, width only", () => {
    const phone = mediaBlock(tokens, "(max-width: 599px)");
    const expected: Record<string, [number, number]> = {
      caption: [12, 16],
      ui: [17, 22],
      body: [17, 22],
      title: [20, 25],
      heading: [22, 28],
      display: [28, 34],
    };
    for (const [role, [size, line]] of Object.entries(expected)) {
      const s = phone.match(new RegExp(`--oaf-text-${role}-size: var\\(--oaf-ref-(font-size-\\d+)\\)`));
      const l = phone.match(new RegExp(`--oaf-text-${role}-line: var\\(--oaf-ref-(line-height-\\d+)\\)`));
      expect(s && refPx(s[1]), `${role} size`).toBe(size);
      expect(l && refPx(l[1]), `${role} line`).toBe(line);
    }
    // Touch alone (a tablet) keeps the desktop roles: the touch block moves no text role.
    expect(mediaBlock(tokens, "(max-width: 599px), (pointer: coarse)")).not.toMatch(/--oaf-text-[\w-]+:/);
  });

  test("field text is the ui role, and the body role (never under 16 px) on a phone or touch screen", () => {
    expect(tokens).toMatch(/--oaf-input-text-size: var\(--oaf-text-ui-size\);/);
    const touch = mediaBlock(tokens, "(max-width: 599px), (pointer: coarse)");
    expect(touch).toMatch(/--oaf-input-text-size: var\(--oaf-text-body-size\);/);
    expect(touch).toMatch(/--oaf-input-text-line: var\(--oaf-text-body-line\);/);
    expect(touch).toMatch(/:where\(\.oaf-field-text\) \{\s*font-size: var\(--oaf-input-text-size\);/);
    expect(refPx("font-size-16")).toBe(16);
    expect(tokens).toMatch(/--oaf-text-body-size: var\(--oaf-ref-font-size-16\);/);
  });

  test("Input, Textarea and the Select trigger wear the field text, not a role of their own", () => {
    render(
      <>
        <Input aria-label="one" />
        <Textarea aria-label="many" />
        <Select value="a" onValueChange={() => {}}>
          <SelectTrigger aria-label="pick">
            <SelectValue />
          </SelectTrigger>
        </Select>
      </>,
    );
    for (const el of [screen.getByRole("textbox", { name: "one" }), screen.getByRole("textbox", { name: "many" }), screen.getByRole("combobox", { name: "pick" })]) {
      expect(el).toHaveClass("oaf-field-text", "text-field");
      expect(el.className).not.toMatch(/\btext-(sm|ui|xs|caption)\b/);
    }
  });

  test("no font size, line height, control size or label-holding width in px in the design system's styles (they follow the text size)", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".css")) files.push(p);
      }
    };
    walk("src/ds");
    files.push("src/index.css");
    const offenders: string[] = [];
    for (const f of files) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/(font-size|line-height|font):\s*[0-9.]+px/.test(line)) offenders.push(`${f}:${i + 1}`);
          if (/--oaf-(text|size|button-height|input-height|composer-min-height|container-sidebar|shell-rail-width|shell-ribbon-room|canvas-ribbon-room|canvas-name-min)[\w-]*:\s*[0-9.]+px/.test(line)) offenders.push(`${f}:${i + 1}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
