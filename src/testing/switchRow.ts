// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect } from "vitest";

/**
 * A screen's switch is the shared one (oaf-ui#466): the drawn `Switch` (not a bare checkbox), in a `SwitchRow` whose
 * words come first and name it, the switch at the row's end.
 */
export function expectSharedSwitchRow(input: HTMLElement, words: string): void {
  expect(input).toHaveRole("switch");
  expect(input).toHaveAccessibleName(words);
  expect(input).toHaveClass("oaf-switch__input");
  const row = input.closest(".oaf-switch-row");
  expect(row, "the switch sits in a SwitchRow").not.toBeNull();
  expect(row!.firstElementChild).toHaveTextContent(words);
  expect(row!.children[1]).toContainElement(input);
}
