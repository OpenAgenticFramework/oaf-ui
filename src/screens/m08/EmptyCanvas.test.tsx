// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The empty canvas wears the empty look (feedback states, empty A): the teal tile, its picture drawn once. */
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { EmptyCanvas } from "./EmptyCanvas";

test("the empty canvas has the empty tone's tile with its picture drawn in once, hidden from assistive technology", () => {
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <EmptyCanvas kinds={[]} />
    </I18nextProvider>,
  );
  const tile = screen.getByTestId("empty-canvas").querySelector("[data-feedback-tile]")!;
  expect(tile).toHaveClass("oaf-feedback-tile");
  expect(tile).toHaveAttribute("aria-hidden", "true");
  const icon = tile.querySelector("[data-draw-icon]")!;
  expect(icon).toHaveClass("fb-draw", "fb-draw-illustrate");
  expect(screen.getByRole("heading", { level: 2 })).toBeVisible();
});
