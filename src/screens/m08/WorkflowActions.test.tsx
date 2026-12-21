// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow's confirm dialogs (feedback states, approved 7 and 7a): confirm turns busy with its gerund
 * while the call is out, Cancel says it waits, and a confirm that cannot be pressed yet says why.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantLeadRouting } from "../../api/fake.workflowSamples";
import { renderSignedIn } from "../harness";
import { CopyWorkflow } from "./WorkflowActions";
import type { Workflow } from "./workflows";

test("Copy with no name says why it waits; while the copy is made it is busy with Creating and Cancel says it waits", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const ids = plantLeadRouting(fake);
  const workflow = { ...fake.workflows.row(ids.leads)!, lock: null, problems: [] } as unknown as Workflow;
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("POST", `/v1/workflows/${ids.leads}/copy`, async (req) => {
    await gate;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <CopyWorkflow workflow={workflow} />);
  await user.click(await screen.findByRole("button", { name: "Copy" }));
  const dialog = await screen.findByRole("dialog");
  const name = within(dialog).getByLabelText("Name of the copy");
  await user.clear(name);
  const confirm = within(dialog).getByRole("button", { name: "Copy" });
  expect(confirm).toHaveAttribute("aria-disabled", "true");
  expect(confirm).toHaveAccessibleDescription("Give the copy a name first.");
  await user.click(confirm);
  expect(fake.requestsTo(`/v1/workflows/${ids.leads}/copy`, "POST")).toHaveLength(0);

  await user.type(name, "Leads two");
  await user.click(within(dialog).getByRole("button", { name: "Copy" }));
  const busy = await within(dialog).findByRole("button", { name: /Creating/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveAccessibleDescription("Wait until the current action finishes.");
  release();
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${ids.leads}/copy`, "POST")).toHaveLength(1));
});
