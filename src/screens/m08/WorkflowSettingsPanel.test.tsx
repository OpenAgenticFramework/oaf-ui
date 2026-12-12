// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workflow's own settings in the editor (oaf-ui#59): every field is set and cleared on the draft,
 * the save goes behind the pending graph save at the revision that one returned, what cannot be saved
 * is said rather than sent, and a published workflow shows the same values read-only.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowEditor from "./WorkflowEditor";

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

const panel = () => screen.findByTestId("workflow-settings", {}, { timeout: 5_000 });
const palette = () => screen.findByRole("navigation", { name: "Add a step" }, { timeout: 5_000 });
/**
 * The panel of the draft editor. The read-only workspace renders first and is replaced once the
 * editor takes the lock, so a panel taken before the palette exists is a node that has been thrown
 * away — and every field on it is read-only.
 */
const editingPanel = async () => {
  await palette();
  return panel();
};
const hosts = (p: HTMLElement) => within(p).getByLabelText("Hosts it may fetch from");
const limit = (p: HTMLElement) => within(p).getByLabelText("Time limit for one run, in seconds");
const vars = (p: HTMLElement) => within(p).getByLabelText("Variables");
const onFail = (p: HTMLElement) => within(p).getByLabelText<HTMLSelectElement>("Workflow to run when a run fails");
const summary = (p: HTMLElement) => within(p).getByLabelText("Keep only a summary of each run");
const save = (p: HTMLElement) => within(p).getByRole("button", { name: "Save settings" });

test("each setting is set from the panel and reaches the draft", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const handler = fake.workflows.draft("On failure");
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();
  expect(save(p)).toBeDisabled();

  await user.type(hosts(p), "api.example.test\nnews.feeds.test");
  await user.type(limit(p), "900");
  await user.selectOptions(onFail(p), handler.id);
  await user.click(summary(p));
  await user.click(vars(p));
  // Pasted, not typed: `{` starts a key sequence for userEvent's keyboard.
  await user.paste('{"region": "eu"}');
  await user.click(save(p));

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
  // Nothing left to save until something else is typed.
  await waitFor(() => expect(save(p)).toBeDisabled());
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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();
  // What was saved is what the fields show.
  expect(hosts(p)).toHaveValue("api.example.test");
  expect(limit(p)).toHaveValue("900");
  expect(summary(p)).toBeChecked();
  expect(onFail(p).value).toBe("wf_oops");

  await user.clear(hosts(p));
  await user.clear(limit(p));
  await user.clear(vars(p));
  await user.selectOptions(onFail(p), "");
  await user.click(summary(p));
  await user.click(save(p));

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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();

  await user.type(hosts(p), "https://api.example.test/v1");
  expect(await within(p).findByText('"https://api.example.test/v1" is not a host name. Write a full host name such as api.example.com, with no https://, path, port or *.')).toBeVisible();
  expect(save(p)).toBeDisabled();
  await user.clear(hosts(p));

  await user.type(limit(p), "0");
  expect(await within(p).findByText("Write a whole number of seconds from 1 to 604800, or leave it empty.")).toBeVisible();
  expect(save(p)).toBeDisabled();
  await user.clear(limit(p));

  await user.click(vars(p));
  await user.paste("[1, 2]");
  expect(await within(p).findByText("Write the variables as one JSON object.")).toBeVisible();
  expect(save(p)).toBeDisabled();

  expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH")).toEqual([]);
});

test("the save goes behind the pending graph save, at the revision that save returned", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  // A save delay far past the test: without the flush the step would still be pending at Save.
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} lockRenewMs={60_000} lockPollMs={60_000} saveDelayMs={600_000} />);
  const p = await editingPanel();
  await user.click(within(await palette()).getByRole("button", { name: "Add Approval" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saving"));

  await user.type(limit(p), "900");
  await user.click(save(p));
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
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();
  await user.type(limit(p), "900");
  fake.failNext("PATCH", `/v1/workflows/${wf.id}`, 409, "workflow.locked");
  await user.click(save(p));
  expect(await within(p).findByRole("alert")).toHaveTextContent("Someone else is editing this workflow.");
  expect(limit(p)).toHaveValue("900");
  expect(fake.workflows.row(wf.id)!.settings.max_run_time_s).toBeUndefined();
});

test("the fields are held while a save is in flight, so nothing typed then is lost", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();
  await user.type(limit(p), "900");
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  fake.on("PATCH", `/v1/workflows/${wf.id}`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await user.click(save(p));
  await waitFor(() => expect(hosts(p)).toHaveAttribute("readonly"));
  await user.type(hosts(p), "late.example.test");
  expect(hosts(p)).toHaveValue("");
  answer();
  await waitFor(() => expect(hosts(p)).not.toHaveAttribute("readonly"));
  expect(limit(p)).toHaveValue("900");
});

test("a workflow past the first page can be the error workflow", async () => {
  const fake = new FakeApi();
  const last = fake.workflows.draft("Past the first page");
  for (let i = 0; i < 201; i++) fake.workflows.draft(`Other ${i}`);
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await editingPanel();
  await waitFor(() => expect(within(onFail(p)).getAllByRole("option")).toHaveLength(203), { timeout: 10_000 });
  expect([...onFail(p).options].map((o) => o.value)).toContain(last.id);
});

test("a published workflow shows its settings read-only, with no Save", async () => {
  const fake = new FakeApi();
  const wf = fake.workflows.draft("Digest", ONE_STEP);
  fake.workflows.row(wf.id)!.settings = { allowed_hosts: ["api.example.test"], max_run_time_s: 900, runner_labels: [], summary_only: false, vars: {} };
  fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowEditor workflowId={wf.id} {...FAST} />);
  const p = await panel();
  expect(hosts(p)).toHaveValue("api.example.test");
  expect(hosts(p)).toHaveAttribute("readonly");
  expect(limit(p)).toHaveAttribute("readonly");
  expect(onFail(p)).toBeDisabled();
  expect(summary(p)).toBeDisabled();
  expect(within(p).queryByRole("button", { name: "Save settings" })).toBeNull();
  expect(within(p).getByText("Open this workflow for editing to change these.")).toBeVisible();
});
