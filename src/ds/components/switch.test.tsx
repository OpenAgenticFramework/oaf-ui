// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { Switch, SwitchRow } from "./switch";

function Row() {
  const [on, setOn] = useState(false);
  return <Switch aria-label="Offer GitHub" checked={on} onChange={(e) => setOn(e.target.checked)} />;
}

test("switch_is_a_native_named_switch_that_the_keyboard_and_a_click_turn", async () => {
  render(<Row />);
  const user = userEvent.setup();
  const sw = screen.getByRole("switch", { name: "Offer GitHub" });
  expect(sw).toHaveAttribute("type", "checkbox");
  expect(sw).not.toBeChecked();
  await user.click(sw);
  expect(sw).toBeChecked();
  sw.focus();
  await user.keyboard(" ");
  expect(sw).not.toBeChecked();
  // The track and knob are drawing only: nothing extra for a screen reader.
  expect(sw.nextElementSibling).toHaveAttribute("aria-hidden", "true");
});

function LabelledRow({ error }: { error?: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <SwitchRow label="Only send email" hint="For a service that only sends." aria-describedby={error ? "err" : undefined} checked={on} onChange={(e) => setOn(e.target.checked)} />
      {error && <p id="err">Pick one</p>}
    </>
  );
}

test("switch_row_is_named_by_its_words_and_described_by_its_hint", () => {
  render(<LabelledRow error />);
  const sw = screen.getByRole("switch", { name: "Only send email" });
  // The shared drawing, not a bare checkbox.
  expect(sw).toHaveClass("oaf-switch__input");
  expect(sw).toHaveAccessibleDescription("For a service that only sends. Pick one");
  // Words first, the switch at the row's end (oaf-ui#466 P1).
  const row = sw.closest(".oaf-switch-row")!;
  expect(row.firstElementChild).toHaveTextContent("Only send email");
  expect(row.children[1]).toContainElement(sw);
});

test("switch_row_words_toggle_the_switch", async () => {
  render(<LabelledRow />);
  const user = userEvent.setup();
  await user.click(screen.getByText("Only send email"));
  expect(screen.getByRole("switch", { name: "Only send email" })).toBeChecked();
});
