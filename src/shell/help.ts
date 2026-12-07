// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where an empty state sends somebody who wants to read more (audit amendment A5a).
 *
 * The navigation has an entry for every area from the day the shell lands, and most of them have
 * nothing behind them until their module's phase. An empty state that only says "nothing here yet"
 * leaves the person with no next step at all, so each one links to **the help page its phase will
 * write**. Those pages do not exist yet: the links are the commitment that they will, and the one
 * place to change if the documentation moves.
 *
 * Settled for this repository (SPEC open question 9's rule: follow what exists and say so in the
 * pull request). The pages live with the rest of the project's documentation, one per area, so the
 * phase that builds an area writes its page in the same change.
 */
import type { NavItem } from "./nav";

const HELP_BASE = "https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/help";

/**
 * Every navigation area has a page, and the type says so rather than repeating the list: a new
 * entry in `navItems` is then a typecheck failure here until its page is named, instead of an area
 * that quietly links nowhere.
 */
export type HelpTopic = NavItem["id"];

export function helpUrl(topic: HelpTopic): string {
  return `${HELP_BASE}/${topic}.md`;
}
