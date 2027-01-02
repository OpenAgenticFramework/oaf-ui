// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";
import { Switch } from "./switch";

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
