// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../api/fake";
import { renderSignedIn } from "../screens/harness";
import CreateWorkspaceDialog from "./CreateWorkspaceDialog";

test("Create workspace is busy while it is made, and Cancel says why it waits", async () => {
  const fake = new FakeApi();
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", "/v1/me/workspaces", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  let closed = 0;
  await renderSignedIn(fake, () => <CreateWorkspaceDialog onClose={() => (closed += 1)} />);
  const dialog = await screen.findByRole("dialog", { name: "Create a workspace" });
  await userEvent.type(within(dialog).getByLabelText("Workspace name"), "Side Project");
  await userEvent.click(within(dialog).getByRole("button", { name: "Create workspace" }));

  const busy = await within(dialog).findByRole("button", { name: /Creating/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveAttribute("aria-disabled", "true");
  expect(cancel).toHaveAccessibleDescription("Wait until the current action finishes.");
  await userEvent.click(cancel);
  expect(closed).toBe(0);

  release();
  await expect.poll(() => closed).toBe(1);
});
