// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { TechnicalLevelContext, type TechnicalLevel } from "../technicalLevel";
import { DetailOnDemand } from "./DetailOnDemand";

const i18n = createI18n("en");

/** The level is a prop, so a rerender models the profile's level arriving after the details mounted. */
function Harness({ level }: { level: TechnicalLevel }) {
  return (
    <I18nextProvider i18n={i18n}>
      <TechnicalLevelContext.Provider value={level}>
        <DetailOnDemand summary={<span>Called agents.create</span>} raw={{ name: "Helper" }} />
      </TechnicalLevelContext.Provider>
    </I18nextProvider>
  );
}

test("a technical level that arrives after mounting opens the details", () => {
  const { rerender } = render(<Harness level="non-technical" />);
  expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
  rerender(<Harness level="technical" />);
  expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText(/"name": "Helper"/)).toBeVisible();
});

test("the reader's own toggle wins over a level that arrives later", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Harness level="non-technical" />);
  await user.click(screen.getByRole("button"));
  await user.click(screen.getByRole("button"));
  // Closed by hand: the level arriving now does not reopen it.
  rerender(<Harness level="technical" />);
  expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText(/"name": "Helper"/)).toBeNull();
});
