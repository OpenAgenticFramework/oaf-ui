// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { Button } from "./button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "./dialog";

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

function Confirm({ field = false }: { field?: boolean }) {
  return (
    <I18nextProvider i18n={createI18n("en")}>
      <Dialog open>
        <DialogContent>
          <DialogTitle>Delete this note?</DialogTitle>
          <DialogDescription>It cannot be brought back.</DialogDescription>
          {field && <input aria-label="Type the name" />}
          <DialogFooter>
            <Button variant="secondary">Cancel</Button>
            <Button>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </I18nextProvider>
  );
}

// #437, HIG Alerts, Buttons: Cancel is never the default button, and a destructive confirm never takes the primary role.
test("a plain confirmation opens with focus on the dialog itself, not on Cancel or the confirm", async () => {
  render(<Confirm />);
  const dialog = screen.getByRole("dialog", { name: "Delete this note?" });
  await waitFor(() => expect(dialog).toHaveFocus());
  expect(screen.getByRole("button", { name: "Cancel" })).not.toHaveFocus();
  expect(screen.getByRole("button", { name: "Delete" })).not.toHaveFocus();
});

test("a dialog with a field before its footer still opens on the field", async () => {
  render(<Confirm field />);
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Type the name" })).toHaveFocus());
});

test("Shift+Tab from the dialog itself goes to its last control, Tab to Cancel", async () => {
  render(<Confirm />);
  const dialog = screen.getByRole("dialog", { name: "Delete this note?" });
  await waitFor(() => expect(dialog).toHaveFocus());
  const user = userEvent.setup();
  await user.keyboard("{Shift>}{Tab}{/Shift}");
  expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  dialog.focus();
  await user.tab();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
});
