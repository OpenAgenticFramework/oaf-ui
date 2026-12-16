// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { MetaLine } from "./MetaLine";

test("test_meta_line_items_carry_no_separator_text_the_line_draws_and_clips_it", () => {
  render(
    <MetaLine aria-label="About this run" data-testid="meta">
      <span>seo</span>
      <span>Published v1</span>
      <span>46 sec</span>
    </MetaLine>,
  );
  const line = screen.getByTestId("meta");
  expect(line).toHaveAttribute("aria-label", "About this run");
  expect(line).toHaveClass("oaf-meta-line");
  // No "·" in the text: a screen reader reads the items, and no separator can be left at the start of a line.
  expect(line.textContent).toBe("seoPublished v146 sec");
  // The separator is every item's ::before, out of the accessibility tree; the line moves back by one and clips it
  // (oaf-ui#140; jsdom lays nothing out, e2e/banner-overflow.spec.ts measures it).
  const css = readFileSync("src/ds/patterns/metaLine.css", "utf8");
  expect(css).toMatch(/\.oaf-meta-line > \*::before \{\s*content: "·" \/ "";/);
  expect(css).toMatch(/margin-inline-start: calc\(-1 \* var\(--_sep\)\)/);
  expect(css).toMatch(/clip-path: inset\([^;]*var\(--_sep\)\);/);
});
