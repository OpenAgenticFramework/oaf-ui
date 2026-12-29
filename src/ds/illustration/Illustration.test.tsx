// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { Illustration } from "./Illustration";
import { DRAWINGS, ILLUSTRATION_NAMES, viewOf } from "./drawings";

const css = readFileSync("src/ds/illustration/illustration.css", "utf8");

/** The body of the first `@media <query> { … }` block of illustration.css. */
function mediaBlock(query: string): string {
  const start = css.indexOf(`@media ${query}`);
  expect(start, `@media ${query}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(start, i);
  }
  throw new Error(`unclosed @media ${query}`);
}

describe("Illustration", () => {
  test.each(ILLUSTRATION_NAMES)("%s renders: its tint, its view box, a trace and a dotted copy of the same shapes", (name) => {
    const { container } = render(<Illustration name={name} />);
    const panel = container.querySelector(".oaf-illustration")!;
    expect(panel).toHaveAttribute("data-illustration", name);
    expect(panel).toHaveAttribute("data-tint", DRAWINGS[name].tint);
    const svg = panel.querySelector("svg")!;
    const [w, h] = viewOf(DRAWINGS[name].size);
    expect(svg).toHaveAttribute("viewBox", `0 0 ${w} ${h}`);
    const shapes = svg.querySelector("defs > g[id]")!;
    expect(shapes.children.length).toBeGreaterThan(2);
    const uses = svg.querySelectorAll("use");
    expect([...uses].map((u) => u.getAttribute("class"))).toEqual(["oaf-illustration__trace", "oaf-illustration__dots"]);
    for (const use of uses) expect(use).toHaveAttribute("href", `#${shapes.id}`);
    // Every grid fill points at this drawing's own pattern.
    const pattern = svg.querySelector("pattern")!;
    for (const filled of shapes.querySelectorAll(".gr")) expect(filled).toHaveAttribute("fill", `url(#${pattern.id})`);
  });

  test("always decoration: aria-hidden, nothing focusable, no name, no role", () => {
    const { container } = render(<Illustration name="needsYou" />);
    const panel = container.firstElementChild!;
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(panel.querySelector("svg")).toHaveAttribute("focusable", "false");
    expect(panel.querySelector("a, button, [tabindex], [role], title")).toBeNull();
    expect(panel).not.toHaveAttribute("role");
  });

  test("ids are unique per instance, so two drawings on a page never share a pattern or a mask", () => {
    const { container } = render(
      <>
        <Illustration name="runs" />
        <Illustration name="runs" />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test("tints: teal only on Needs you; blue on agents, onboarding and the agent examples; white-grey elsewhere", () => {
    const by = (tint: string) => ILLUSTRATION_NAMES.filter((n) => DRAWINGS[n].tint === tint).sort();
    expect(by("teal")).toEqual(["needsYou"]);
    expect(by("blue")).toEqual(["agents", "exampleEmail", "exampleNews", "onboarding", "onboardingAsk"]);
    expect(by("line")).toEqual(
      ["blocked", "connections", "empty", "exampleNotes", "exampleTriage", "noMatch", "notFound", "runs", "templates", "workflows"].sort(),
    );
  });

  test("draws in through a mask by default; draw={false} has no mask", () => {
    const drawn = render(<Illustration name="workflows" />).container;
    expect(drawn.querySelector("mask .oaf-illustration__reveal")).not.toBeNull();
    expect(drawn.querySelector("g[data-draw]")).toHaveAttribute("mask");
    const still = render(<Illustration name="workflows" draw={false} />).container;
    expect(still.querySelector("mask")).toBeNull();
    expect(still.querySelector("svg > g")).not.toHaveAttribute("mask");
  });

  test("hideOnPhone leaves the drawing out under 600 px, and only then", () => {
    const shown = render(<Illustration name="onboardingAsk" />).container.firstElementChild;
    expect(shown).not.toHaveClass("oaf-illustration--wide-only");
    const wide = render(<Illustration name="onboardingAsk" hideOnPhone />).container.firstElementChild;
    expect(wide).toHaveClass("oaf-illustration--wide-only");
    expect(mediaBlock("(max-width: 599px)")).toMatch(/\.oaf-illustration--wide-only\s*\{\s*display:\s*none/);
  });

  test("Home example drawings are bands; the rest are panels", () => {
    const bands = ILLUSTRATION_NAMES.filter((n) => DRAWINGS[n].size === "band").sort();
    expect(bands).toEqual(["exampleEmail", "exampleNews", "exampleNotes", "exampleTriage"]);
    const { container } = render(<Illustration name="exampleNews" />);
    expect(container.firstElementChild).toHaveAttribute("data-size", "band");
  });
});

describe("illustration.css modes", () => {
  test("motion: one draw-in only when motion is allowed, never looping", () => {
    expect(mediaBlock("(prefers-reduced-motion: no-preference)")).toMatch(/animation: oaf-illustration-draw var\(--oaf-motion-duration-illustrate\)/);
    expect(css).not.toMatch(/infinite/);
    // Outside that block nothing animates.
    const outside = css.replace(mediaBlock("(prefers-reduced-motion: no-preference)"), "");
    expect(outside).not.toMatch(/animation:/);
  });

  test("increased contrast: no dots, no inner grid, solid wider trace", () => {
    const more = mediaBlock("(prefers-contrast: more)");
    expect(more).toMatch(/\.oaf-illustration__dots\s*\{\s*display: none;/);
    expect(more).toMatch(/--oaf-illustration-fill-opacity: 0;/);
    expect(more).toMatch(/opacity: 1;\s*stroke-width: var\(--oaf-illustration-stroke-more\);/);
  });

  test("forced colours: system ink, no dots, glow, grid or wash", () => {
    const forced = mediaBlock("(forced-colors: active)");
    expect(forced).toMatch(/--oaf-illustration-tone: CanvasText;/);
    expect(forced).toMatch(/--oaf-illustration-glow: none;/);
    expect(forced).toMatch(/--oaf-illustration-wash: 0%;/);
    expect(forced).toMatch(/\.oaf-illustration__dots\s*\{\s*display: none;/);
  });

  test("reduced transparency: no glow, no wash", () => {
    const less = mediaBlock("(prefers-reduced-transparency: reduce)");
    expect(less).toMatch(/--oaf-illustration-glow: none;/);
    expect(less).toMatch(/--oaf-illustration-wash: 0%;/);
  });

  test("tokens only: no colour literal but the system colours of forced colours", () => {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(withoutComments).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i);
    expect(withoutComments.replace(mediaBlock("(forced-colors: active)"), "")).not.toMatch(/CanvasText|\bCanvas\b/);
  });
});
