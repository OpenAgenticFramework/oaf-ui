// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";

test("a plain dialog's title keeps the close button's room at its end, so a long name never runs under it", () => {
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <Dialog open>
        <DialogContent>
          <DialogTitle>Publish Customer support triage assistant for the billing team</DialogTitle>
          <DialogDescription>It goes live for everyone.</DialogDescription>
        </DialogContent>
      </Dialog>
    </I18nextProvider>,
  );
  expect(screen.getByRole("heading", { name: /^Publish Customer support/ })).toHaveClass("pr-(--oaf-dialog-close-room)");
  // The room covers the close button drawn 44 on touch with its region, from the dialog's edge (jsdom lays nothing out).
  expect(readFileSync("src/ds/tokens.css", "utf8")).toMatch(/--oaf-dialog-close-room: 3rem;/);
});
