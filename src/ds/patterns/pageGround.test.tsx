// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The page ground (TOKENS.md "Page ground"): the dot grid's tokens and modes, and the plates the shared page parts
 * put under loose text. The browser side (the root draws it, the modes turn it off, axe) is e2e/page-ground.spec.ts.
 */
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Page, PageHeader, PLATED_WIDTHS, type PageWidth } from "./Page";
import { SectionLinks } from "./SectionLinks";

const tokens = readFileSync("src/ds/tokens.css", "utf8");
const index = readFileSync("src/index.css", "utf8");

/** The declarations of the first rule block that follows `head` in `css`. */
function block(css: string, head: string): string {
  const at = css.indexOf(head);
  expect(at, head).toBeGreaterThan(-1);
  const open = css.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error(`unclosed block after ${head}`);
}

describe("page ground tokens", () => {
  test("the page grid is the agent canvas dot: its colour, 2 px every 24 px", () => {
    expect(tokens).toMatch(/--oaf-page-dot-color: var\(--oaf-diagram-dot-color\);/);
    expect(tokens).toMatch(/--oaf-page-dot-gap: 24px;/);
    expect(tokens).toMatch(/--oaf-page-dot-size: 2px;/);
    expect(tokens).toMatch(/--oaf-plate-spread: 8px;/);
    expect(tokens).toMatch(/--oaf-page-ground-image: radial-gradient\(/);
  });

  test("no dots under increased contrast, in forced colours and in print; no plate spread on paper", () => {
    expect(block(tokens, "@media (prefers-contrast: more), (forced-colors: active), print")).toMatch(/--oaf-page-ground-image: none;/);
    expect(block(tokens, "@media print {")).toMatch(/--oaf-plate-spread: 0px;/);
  });

  test("the root draws it, scrolling with the document; the body does not paint over it", () => {
    const root = block(index, "  html {\n    background-image");
    expect(root).toMatch(/background-image: var\(--oaf-page-ground-image\);/);
    expect(root).toMatch(/background-size: var\(--oaf-page-dot-gap\) var\(--oaf-page-dot-gap\);/);
    expect(root).not.toMatch(/background-attachment: fixed/);
    expect(block(index, "  body {\n    background-color: transparent")).toMatch(/background-color: transparent;/);
    const plate = block(index, "@utility oaf-plate");
    expect(plate).toMatch(/background-color: var\(--oaf-color-bg-page\);/);
    expect(plate).toMatch(/box-shadow: 0 0 0 var\(--oaf-plate-spread\) var\(--oaf-color-bg-page\);/);
  });
});

describe("plates", () => {
  test("the page title, what leads it and what sits beside it are on one plate; the action is not", () => {
    render(<PageHeader title="Runs" leading={<span>lead</span>} action={<button type="button">New</button>}>
      <span>beside</span>
    </PageHeader>);
    const plate = screen.getByRole("heading", { level: 1, name: "Runs" }).parentElement!;
    expect(plate).toHaveClass("oaf-plate");
    expect(plate).toContainElement(screen.getByText("lead"));
    expect(plate).toContainElement(screen.getByText("beside"));
    expect(plate).not.toContainElement(screen.getByRole("button", { name: "New" }));
  });

  test("a form or reading page is one plate; a collection or diagram page keeps the grid between its parts", () => {
    const widths: PageWidth[] = ["form", "content", "list", "wide", "grid", "full"];
    for (const width of widths) {
      const { container, unmount } = render(<Page width={width}>x</Page>);
      expect(container.querySelector("[data-page]")!.classList.contains("oaf-plate"), width).toBe(PLATED_WIDTHS.has(width));
      unmount();
    }
    expect([...PLATED_WIDTHS]).toEqual(["form", "content"]);
  });

  test("section links sit on a plate", () => {
    render(<SectionLinks label="Sections" links={[{ id: "a", href: "/a", label: "A" }]} current="a" />);
    expect(screen.getByRole("navigation", { name: "Sections" }).querySelector("ul")).toHaveClass("oaf-plate");
  });
});
