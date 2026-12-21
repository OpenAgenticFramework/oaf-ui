// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Sharing an agent or a workflow (oaf-api#154): the Share button is offered to whoever may change who
 * sees it (its creator, an admin or the owner), and the dialog sends the whole list with `PUT
 * /v1/access/{kind}/{id}`, team shares it does not edit included, and shows a refusal in its words.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentPage from "../m06/AgentProfile";
import WorkflowPage from "../m08/WorkflowPage";
import "../m06/agentPageTest";
import { ShareButton } from "./ShareAccess";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const NINA = { user_id: "usr_nina", membership_id: "mem_nina", name: "Nina", email: "nina@example.test", role: "builder", language: "en" } as const;
const BRUNO = { user_id: "usr_bruno", membership_id: "mem_bruno", name: "Bruno", email: "bruno@example.test", role: "operator", language: "es" } as const;

function seed(role: FakeApi["me"]["role"] = "builder"): FakeApi {
  const fake = new FakeApi();
  fake.me.role = role;
  fake.members.push({ ...NINA }, { ...BRUNO });
  return fake;
}

/** Share sits in the page's More actions menu, so the header stays as narrow as it was. */
async function share(): Promise<HTMLElement | null> {
  const more = screen.queryByRole("button", { name: "More actions" });
  if (!more) return null;
  await userEvent.setup().click(more);
  const item = await screen.findAllByRole("menuitem").then(
    (items) => items.find((i) => i.textContent === "Share") ?? null,
    () => null,
  );
  await userEvent.setup().keyboard("{Escape}");
  return item;
}

test("the agent page offers Share to its creator and to an admin, not to another builder", async () => {
  const mine = seed("builder");
  const agent = mine.publishAgent({ name: "Support bot" });
  const first = await renderSignedIn(mine, () => <AgentPage agentId={agent.id} />);
  expect(await screen.findByRole("heading", { name: "Support bot" })).toBeVisible();
  expect(await share()).not.toBeNull();
  first.unmount();

  const other = seed("builder");
  const theirs = other.publishAgent({ name: "Their bot" });
  theirs.created_by = "usr_nina";
  const second = await renderSignedIn(other, () => <AgentPage agentId={theirs.id} />);
  expect(await screen.findByRole("heading", { name: "Their bot" })).toBeVisible();
  expect(await share()).toBeNull();
  second.unmount();

  const admin = seed("admin");
  const hers = admin.publishAgent({ name: "Her bot" });
  hers.created_by = "usr_nina";
  await renderSignedIn(admin, () => <AgentPage agentId={hers.id} />);
  expect(await screen.findByRole("heading", { name: "Her bot" })).toBeVisible();
  expect(await share()).not.toBeNull();
});

test("the workflow page offers Share to its creator and to an admin, not to another builder", async () => {
  const open = async (role: FakeApi["me"]["role"], createdBy: string | null) => {
    const fake = seed(role);
    const wf = fake.workflows.draft("Intake");
    if (createdBy) fake.workflows.rows.find((w) => w.id === wf.id)!.created_by = createdBy;
    const view = await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Intake" }, { timeout: 5_000 })).toBeVisible();
    const shown = (await share()) !== null;
    view.unmount();
    return shown;
  };
  expect(await open("builder", null)).toBe(true);
  // A viewer is offered no edit, and changing who may use it is one: not even on one they made.
  expect(await open("viewer", null)).toBe(false);
  expect(await open("builder", "usr_nina")).toBe(false);
  expect(await open("admin", "usr_nina")).toBe(true);
  expect(await open("owner", "usr_nina")).toBe(true);
});

test("adding a person who can edit sends the whole list, read, run, edit and test", async () => {
  const fake = seed("builder");
  const agent = fake.publishAgent({ name: "Support bot" });
  await renderSignedIn(fake, () => <ShareButton kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  const dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  expect(await within(dialog).findByText("It is not shared with anyone yet.")).toBeVisible();

  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Add a person" }), "Nina");
  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Access for the new person" }), "Can edit");
  await user.click(within(dialog).getByRole("button", { name: "Add" }));
  expect(within(dialog).getByRole("combobox", { name: "Access for Nina" })).toHaveDisplayValue("Can edit");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/access/agent/${agent.id}`, "PUT").map((r) => r.body)).toEqual([
    { shares: [{ user_id: "usr_nina", actions: ["agent.read", "agent.run", "agent.edit", "agent.test"] }] },
  ]);
});

test("a person who can use a workflow can see it: only workflow.read, as running one needs edit", async () => {
  const fake = seed("builder");
  const wf = fake.workflows.draft("Intake");
  await renderSignedIn(fake, () => <ShareButton kind="workflow" id={wf.id} name="Intake" createdBy={fake.me.user_id} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  const dialog = await screen.findByRole("dialog", { name: "Share Intake" });
  await user.selectOptions(await within(dialog).findByRole("combobox", { name: "Add a person" }), "Bruno");
  await user.click(within(dialog).getByRole("button", { name: "Add" }));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/access/workflow/${wf.id}`, "PUT")).toHaveLength(1));
  expect(fake.requestsTo(`/v1/access/workflow/${wf.id}`, "PUT")[0].body).toEqual({ shares: [{ user_id: "usr_bruno", actions: ["workflow.read"] }] });
});

test("removing a person keeps the team shares the dialog does not change", async () => {
  const fake = seed("admin");
  const agent = fake.publishAgent({ name: "Support bot" });
  agent.created_by = "usr_nina";
  fake.access.teams.push({ team_id: "team_sales", name: "Sales" });
  fake.access.shares.set(`agent:${agent.id}`, [
    { team_id: "team_sales", actions: ["agent.read", "agent.publish"] },
    { user_id: "usr_bruno", actions: ["agent.read", "agent.run"] },
  ]);
  await renderSignedIn(fake, () => <ShareButton kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  const dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  expect(await within(dialog).findByText("Made by Nina")).toBeVisible();
  expect(await within(dialog).findByText("Sales (team)")).toBeVisible();
  expect(within(dialog).getByRole("combobox", { name: "Access for Bruno" })).toHaveDisplayValue("Can use");

  await user.click(within(dialog).getByRole("button", { name: "Remove Bruno" }));
  expect(within(dialog).queryByRole("combobox", { name: "Access for Bruno" })).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/access/agent/${agent.id}`, "PUT").map((r) => r.body)).toEqual([
    { shares: [{ team_id: "team_sales", actions: ["agent.read", "agent.publish"] }] },
  ]);
  expect(fake.access.shares.get(`agent:${agent.id}`)).toEqual([{ team_id: "team_sales", actions: ["agent.read", "agent.publish"] }]);
});

test("a refusal is shown in the service's words and the dialog stays open", async () => {
  const fake = seed("builder");
  const agent = fake.publishAgent({ name: "Support bot" });
  await renderSignedIn(fake, () => <ShareButton kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  const dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  await user.selectOptions(await within(dialog).findByRole("combobox", { name: "Add a person" }), "Nina");
  await user.click(within(dialog).getByRole("button", { name: "Add" }));
  fake.failNext("PUT", `/v1/access/agent/${agent.id}`, 400, "auth.action_not_shareable");
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent("That permission cannot be shared.");
  expect(screen.getByRole("dialog", { name: "Share Support bot" })).toBeVisible();
  expect(fake.access.shares.get(`agent:${agent.id}`)).toBeUndefined();
});

test("reopening the dialog starts from what the service says now, not from an earlier read", async () => {
  const fake = seed("admin");
  const agent = fake.publishAgent({ name: "Support bot" });
  agent.created_by = "usr_nina";
  fake.access.shares.set(`agent:${agent.id}`, [{ user_id: "usr_bruno", actions: ["agent.read", "agent.run"] }]);
  await renderSignedIn(fake, () => <ShareButton kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  let dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  expect(await within(dialog).findByRole("combobox", { name: "Access for Bruno" })).toBeVisible();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  // Somebody else took Bruno off while the dialog was closed.
  fake.access.shares.set(`agent:${agent.id}`, []);
  await user.click(screen.getByRole("button", { name: "Share" }));
  dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  expect(await within(dialog).findByText("Made by Nina")).toBeVisible();
  expect(within(dialog).queryByRole("combobox", { name: "Access for Bruno" })).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/access/agent/${agent.id}`, "PUT").map((r) => r.body)).toEqual([{ shares: [] }]);
});

test("the dialog says nobody yet in the empty look, says why Add waits, and Save is busy while it is sent", async () => {
  const fake = seed("builder");
  const agent = fake.publishAgent({ name: "Support bot" });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const fetch = fake.fetch;
  Object.assign(fake, {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request && input.method === "PUT" && input.url.endsWith(`/v1/access/agent/${agent.id}`)) await held;
      return fetch(input, init);
    },
  });
  await renderSignedIn(fake, () => <ShareButton kind="agent" id={agent.id} name={agent.name} createdBy={agent.created_by} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Share" }));
  const dialog = await screen.findByRole("dialog", { name: "Share Support bot" });
  const nobody = await within(dialog).findByTestId("share-nobody");
  expect(nobody).toHaveTextContent("It is not shared with anyone yet.");
  expect(nobody.querySelector("[data-draw-icon]")).not.toBeNull();

  const add = within(dialog).getByRole("button", { name: "Add" });
  expect(add).toHaveAttribute("aria-disabled", "true");
  expect(add).toHaveAccessibleDescription(/Choose a person first\./);

  await user.selectOptions(within(dialog).getByRole("combobox", { name: "Add a person" }), "Nina");
  await user.click(within(dialog).getByRole("button", { name: "Add" }));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));
  const saving = await within(dialog).findByRole("button", { name: /Saving/ });
  expect(saving).toHaveAttribute("aria-busy", "true");
  expect(saving).toHaveFocus();
  release();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
