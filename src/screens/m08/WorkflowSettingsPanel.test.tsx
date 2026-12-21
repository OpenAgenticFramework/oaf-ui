// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow's own settings (oaf-ui#59), a part of the workflow page's Edit tab (oaf-ui#114), saved field by
 * field: every field is set and cleared on the draft, the save goes behind the pending graph save at the revision
 * that one returned, what cannot be saved is said rather than sent, and while somebody else holds the lock the same
 * values are read-only.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";
import { WorkflowSettingsPanel } from "./WorkflowSettingsPanel";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 60_000, lockPollMs: 60_000, saveDelayMs: 5 };

const ONE_STEP: WorkflowGraph = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

type User = ReturnType<typeof userEvent.setup>;
/** Opens Edit's Settings part. */
async function settingsPart(user: User) {
  await user.click(await screen.findByRole("tab", { name: "Edit" }, { timeout: 5_000 }));
  await user.click(within(await screen.findByTestId("edit-root", {}, { timeout: 5_000 })).getByRole("button", { name: /^Settings/ }));
  return screen.findByTestId("workflow-settings", {}, { timeout: 5_000 });
}
/**
 * The panel once the draft is this person's: its fields are read-only until the lock is taken, so a panel taken
 * before the save state shows in the head would be the read-only one.
 */
const editingPanel = async (user: User) => {
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  return settingsPart(user);
};
const hosts = (p: HTMLElement) => within(p).getByLabelText("Hosts it may fetch from");
const limit = (p: HTMLElement) => within(p).getByLabelText("Time limit for one run, in seconds");
const vars = (p: HTMLElement) => within(p).getByLabelText("Variables");
const onFail = (p: HTMLElement) => within(p).getByLabelText<HTMLSelectElement>("Workflow to run when a run fails");
const summary = (p: HTMLElement) => within(p).getByLabelText("Keep only a summary of each run");
/** The settings saves sent so far (a graph save carries no settings). */
const settingsSaves = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/workflows/${id}`, "PATCH").filter((r) => (r.body as { settings?: unknown }).settings !== undefined);
/** Waits for the `count`th settings save to be answered and read back: the fields are held until then. */
async function saved(fake: FakeApi, id: string, p: HTMLElement, count: number) {
  await waitFor(() => expect(settingsSaves(fake, id)).toHaveLength(count));
  await waitFor(() => expect(hosts(p)).not.toHaveAttribute("readonly"));
}

test("each setting is set from the panel and reaches the draft, a field on leaving it and a choice at once", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const handler = fake.workflows.draft("On failure");
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  expect(within(p).queryByRole("button", { name: "Save settings" })).toBeNull();

  await user.type(hosts(p), "api.example.test\nnews.feeds.test");
  await user.tab();
  await saved(fake, wf.id, p, 1);
  await user.type(limit(p), "900");
  await user.tab();
  await saved(fake, wf.id, p, 2);
  await user.selectOptions(onFail(p), handler.id);
  await saved(fake, wf.id, p, 3);
  await user.click(summary(p));
  await saved(fake, wf.id, p, 4);
  await user.click(vars(p));
  // Pasted, not typed: `{` starts a key sequence for userEvent's keyboard.
  await user.paste('{"region": "eu"}');
  await user.tab();
  await saved(fake, wf.id, p, 5);

  await waitFor(() =>
    expect(fake.workflows.row(wf.id)!.settings).toEqual({
      allowed_hosts: ["api.example.test", "news.feeds.test"],
      error_workflow_id: handler.id,
      max_run_time_s: 900,
      runner_labels: [],
      summary_only: true,
      vars: { region: "eu" },
    }),
  );
  expect(await within(p).findByText("Settings saved.")).toBeVisible();
});

test("an emptied field clears that setting rather than saving it empty", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  fake.workflows.row(wf.id)!.settings = {
    allowed_hosts: ["api.example.test"],
    error_workflow_id: "wf_oops",
    max_run_time_s: 900,
    runner_labels: ["eu-west"],
    summary_only: true,
    vars: { region: "eu" },
  };
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  // What was saved is what the fields show.
  expect(hosts(p)).toHaveValue("api.example.test");
  expect(limit(p)).toHaveValue("900");
  expect(summary(p)).toBeChecked();
  expect(onFail(p).value).toBe("wf_oops");

  await user.clear(hosts(p));
  await user.tab();
  await saved(fake, wf.id, p, 1);
  await user.clear(limit(p));
  await user.tab();
  await saved(fake, wf.id, p, 2);
  await user.clear(vars(p));
  await user.tab();
  await saved(fake, wf.id, p, 3);
  await user.selectOptions(onFail(p), "");
  await saved(fake, wf.id, p, 4);
  await user.click(summary(p));
  await saved(fake, wf.id, p, 5);

  await waitFor(() =>
    expect(fake.workflows.row(wf.id)!.settings).toEqual({
      allowed_hosts: [],
      error_workflow_id: null,
      max_run_time_s: null,
      // Runner labels are another ticket's field (oaf-ui#25) and are carried through untouched.
      runner_labels: ["eu-west"],
      summary_only: false,
      vars: {},
    }),
  );
});

test("a web address, a bad time limit and broken variables are said and never sent", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);

  await user.type(hosts(p), "https://api.example.test/v1");
  await user.tab();
  expect(await within(p).findByText('"https://api.example.test/v1" is not a host name. Write a full host name such as api.example.com, with no https://, path, port or *.')).toBeVisible();
  await user.clear(hosts(p));

  await user.type(limit(p), "0");
  await user.tab();
  expect(await within(p).findByText("Write a whole number of seconds from 1 to 604800, or leave it empty.")).toBeVisible();
  await user.clear(limit(p));

  await user.click(vars(p));
  await user.paste("[1, 2]");
  await user.tab();
  expect(await within(p).findByText("Write the variables as one JSON object.")).toBeVisible();

  await new Promise((r) => setTimeout(r, 60));
  expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH")).toEqual([]);
});

test("the save goes behind the pending graph save, at the revision that save returned", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  // A save delay far past the test: without the flush the step would still be pending at the settings save.
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} saveDelayMs={600_000} />);
  await editingPanel(user);
  // Add step opens the new step in Edit; Settings is opened again after it.
  await user.click(screen.getByTestId("add-step"));
  await user.click(within(await screen.findByTestId("add-step-list")).getByRole("button", { name: "Add Approval" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saving"));
  await user.click(within(await screen.findByTestId("edit-step")).getByRole("button", { name: "Back to Edit" }));
  await user.click(within(await screen.findByTestId("edit-root")).getByRole("button", { name: /^Settings/ }));
  const p = await screen.findByTestId("workflow-settings");

  await user.type(limit(p), "900");
  await user.tab();
  await waitFor(() => expect(fake.workflows.row(wf.id)!.settings.max_run_time_s).toBe(900));
  const patches = fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH");
  expect(patches.map((r) => r.headers.get("if-match"))).toEqual(['"1"', '"2"']);
  // The graph save went first and the step it carried is still in the draft.
  expect((fake.workflows.row(wf.id)!.graph.nodes ?? []).map((n) => n.id)).toContain("approval");
});

test("a refused save is shown in the panel and the fields keep what was typed", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  await user.type(limit(p), "900");
  fake.failNext("PATCH", `/v1/workflows/${wf.id}`, 409, "workflow.locked");
  await user.tab();
  expect(await within(p).findByRole("alert")).toHaveTextContent("Someone else is editing this workflow.");
  expect(limit(p)).toHaveValue("900");
  expect(fake.workflows.row(wf.id)!.settings.max_run_time_s).toBeUndefined();
});

test("the fields are held while a save is in flight, so nothing typed then is lost", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  await user.type(limit(p), "900");
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  fake.on("PATCH", `/v1/workflows/${wf.id}`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await user.tab();
  await waitFor(() => expect(hosts(p)).toHaveAttribute("readonly"));
  await user.type(hosts(p), "late.example.test");
  expect(hosts(p)).toHaveValue("");
  answer();
  await waitFor(() => expect(hosts(p)).not.toHaveAttribute("readonly"));
  expect(limit(p)).toHaveValue("900");
});

test("a workflow past the first page can be the error workflow", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const last = fake.workflows.draft("Past the first page");
  for (let i = 0; i < 201; i++) fake.workflows.draft(`Other ${i}`);
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  await waitFor(() => expect(within(onFail(p)).getAllByRole("option")).toHaveLength(203), { timeout: 10_000 });
  expect([...onFail(p).options].map((o) => o.value)).toContain(last.id);
});

test("while somebody else edits a published workflow, its settings are read-only, with no Save", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  fake.workflows.row(wf.id)!.settings = { allowed_hosts: ["api.example.test"], max_run_time_s: 900, runner_labels: [], summary_only: false, vars: {} };
  fake.workflows.publishAsSomebody(wf.id);
  // Opening Edit takes a free lock (decision 23): only somebody else's keeps the settings read-only.
  fake.workflows.plantLock(wf.id, "usr_2");
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await settingsPart(user);
  expect(hosts(p)).toHaveValue("api.example.test");
  expect(hosts(p)).toHaveAttribute("readonly");
  expect(limit(p)).toHaveAttribute("readonly");
  expect(onFail(p)).toBeDisabled();
  expect(summary(p)).toBeDisabled();
  expect(within(p).queryByRole("button", { name: "Save settings" })).toBeNull();
  expect(within(p).getByText("Open this workflow for editing to change these.")).toBeVisible();
});

test("autosave says nothing while typing; a problem is one alert with its icon on leaving the field, and goes as soon as it is fixed", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  const p = await editingPanel(user);
  await user.type(limit(p), "0");
  expect(within(p).queryByText("Write a whole number of seconds from 1 to 604800, or leave it empty.")).toBeNull();
  await user.tab();
  const message = await within(p).findByText("Write a whole number of seconds from 1 to 604800, or leave it empty.");
  const alert = message.closest("[data-field-error]")!;
  expect(alert).toHaveAttribute("role", "alert");
  expect(alert.querySelector("svg")).not.toBeNull();
  expect(within(p).getAllByRole("alert")).toHaveLength(1);
  expect(limit(p)).toHaveAttribute("aria-invalid", "true");
  await user.clear(limit(p));
  await user.type(limit(p), "60");
  await waitFor(() => expect(within(p).queryByText("Write a whole number of seconds from 1 to 604800, or leave it empty.")).toBeNull());
});

test("with Save: nothing changed says why it waits; two problems on Save show the summary, focused, and nothing is sent", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  const workflow = { id: wf.id, settings: fake.workflows.row(wf.id)!.settings } as Parameters<typeof WorkflowSettingsPanel>[0]["workflow"];
  const sync = { flush: async () => 1, refresh: async () => undefined };
  await renderSignedIn(fake, () => <WorkflowSettingsPanel workflow={workflow} editable sync={sync} />);
  const p = await screen.findByTestId("workflow-settings");
  const save = within(p).getByRole("button", { name: "Save settings" });
  expect(save).toHaveAttribute("aria-disabled", "true");
  expect(save).toHaveAccessibleDescription("Nothing has changed yet.");
  await user.type(limit(p), "0");
  await user.click(vars(p));
  await user.paste("[1, 2]");
  expect(within(p).queryAllByRole("alert")).toHaveLength(0);
  await user.click(within(p).getByRole("button", { name: "Save settings" }));
  const box = await within(p).findByTestId("error-summary");
  await waitFor(() => expect(box).toHaveFocus());
  expect(within(box).getAllByRole("link")).toHaveLength(2);
  expect(within(p).getAllByRole("alert")).toHaveLength(1);
  expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH")).toEqual([]);
});
