// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunCap from "./RunCap";

function operator(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

async function pickWorkspace(user: ReturnType<typeof userEvent.setup>, name: string) {
  const trigger = await screen.findByRole("combobox", { name: "Workspace" });
  await waitFor(() => expect(trigger).toBeEnabled());
  await user.click(trigger);
  await user.click(await screen.findByRole("option", { name }));
}

test("operator_sets_workspace_run_cap", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <RunCap />);
  const user = userEvent.setup();
  const section = await screen.findByRole("region", { name: "A workspace's limit" });

  await pickWorkspace(user, "Beta Labs");
  await user.type(within(section).getByLabelText("Runs at once"), "25");
  await user.click(within(section).getByRole("button", { name: "Set limit" }));
  const dialog = await screen.findByRole("dialog", { name: "Change Beta Labs's limit?" });
  // Asked first: nothing has been sent yet.
  expect(fake.workspaceRunCaps.size).toBe(0);
  await user.click(within(dialog).getByRole("button", { name: "Change limit" }));

  expect(await within(section).findByRole("status")).toHaveTextContent("Beta Labs may now have 25 runs at once.");
  expect(fake.workspaceRunCaps.get("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).toBe(25);

  // And back on the default: the override is cleared with `{cap: null}`.
  await user.click(within(section).getByRole("button", { name: "Use the default" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Put Beta Labs back on the default?" })).getByRole("button", { name: "Change limit" }));
  expect(await within(section).findByRole("status")).toHaveTextContent("Beta Labs now follows the default.");
  expect(fake.workspaceRunCaps.has("ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62")).toBe(false);
  expect(fake.requestsTo("/v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/run-cap", "PUT").at(-1)?.body).toEqual({ cap: null });
});

test("the default cap is confirmed, and a refusal stays in the dialog", async () => {
  const fake = operator();
  await renderSignedIn(fake, () => <RunCap />);
  const user = userEvent.setup();
  const section = await screen.findByRole("region", { name: "Default limit" });

  await user.type(within(section).getByLabelText("Runs at once"), "5000");
  await user.click(within(section).getByRole("button", { name: "Set default" }));
  const dialog = await screen.findByRole("dialog", { name: "Change the default limit?" });
  await user.click(within(dialog).getByRole("button", { name: "Change limit" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("The run limit must be a positive number within the installation maximum.");
  expect(fake.defaultRunCap).toBe(10);
  await user.click(within(dialog).getByRole("button", { name: "Go back" }));

  await user.clear(within(section).getByLabelText("Runs at once"));
  await user.type(within(section).getByLabelText("Runs at once"), "20");
  await user.click(within(section).getByRole("button", { name: "Set default" }));
  await user.click(within(await screen.findByRole("dialog", { name: "Change the default limit?" })).getByRole("button", { name: "Change limit" }));
  expect(await within(section).findByRole("status")).toHaveTextContent("The default is now 20 runs at once.");
  expect(fake.defaultRunCap).toBe(20);
});

test("a workspace list that cannot be read is shown, not swallowed", async () => {
  const fake = operator();
  fake.failNext("GET", "/v1/operator/workspaces", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <RunCap />);
  const section = await screen.findByRole("region", { name: "A workspace's limit" });
  expect(await within(section).findByRole("alert")).toBeVisible();
  expect(within(section).getByRole("button", { name: "Use the default" })).toBeDisabled();
});
