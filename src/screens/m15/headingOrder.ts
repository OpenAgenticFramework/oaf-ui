// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Test helper: the heading outline of a screen, and whether it skips a level (oaf-ui#167).
 *
 * Two reads of the same rule: axe's own `heading-order`, and a plain walk of the headings in
 * document order (the first is an h1, none goes down more than one level at a time). The walk
 * names the levels it saw, so a failure says which card is at the wrong level.
 */
import axe from "axe-core";

export function headingLevels(root: ParentNode): number[] {
  return [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => Number(h.tagName.slice(1)));
}

export async function headingOrderProblems(root: HTMLElement): Promise<string[]> {
  const levels = headingLevels(root);
  const problems: string[] = [];
  if (levels[0] !== 1) problems.push(`the first heading is h${levels[0]}, not h1 (${levels.join(",")})`);
  levels.forEach((level, i) => {
    if (i > 0 && level > levels[i - 1]! + 1) problems.push(`heading ${i} skips from h${levels[i - 1]} to h${level} (${levels.join(",")})`);
  });
  const result = await axe.run(root, { runOnly: ["heading-order"], resultTypes: ["violations"] });
  for (const v of result.violations) problems.push(`axe ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  return problems;
}
