// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A person hands a workflow's run files from its Run tab (oaf-ui#267), to the live version and to the draft. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 20_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };
const pdf = () => new File(["%PDF"], "invoice.pdf", { type: "application/pdf" });
const REF = { $file: "fil_1", name: "invoice.pdf", content_type: "application/pdf", size: 4 };

function graphWith(slug: string): WorkflowGraph {
  return {
    nodes: [
      { id: "start", kind: { slug, version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" },
      { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" },
    ],
    edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
  };
}
async function open(slug: string, publish: boolean) {
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Invoices", graphWith(slug));
  if (publish) fake.workflows.publishAsSomebody(wf.id);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={wf.id} {...FAST} />);
  return { fake, wf };
}

test("a workflow that asks for no field still takes a file, uploaded for it and named in the run's input", async () => {
  const user = userEvent.setup();
  const { fake, wf } = await open("trigger.manual", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  await user.upload(form.getByTestId("attach-input"), pdf());
  await user.click(form.getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run");
  expect(fake.requestsTo("/v1/files", "POST")[0].body).toMatchObject({ owner: { kind: "workflow", id: wf.id } });
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as { input: unknown }).input).toEqual({ files: [REF] });
  expect(screen.getByTestId("run-cards")).toHaveTextContent("Files: invoice.pdf");
});

test("a file goes with one run: the next one has none, and the card's Run again sends it once more", async () => {
  const user = userEvent.setup();
  const { fake } = await open("trigger.manual", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  const sent = () => fake.requestsTo("/v1/runs", "POST").map((r) => (r.body as { input?: unknown }).input);
  const run = async () => {
    await waitFor(() => expect(form.getByRole("button", { name: "Run" })).not.toHaveAttribute("aria-busy", "true"));
    await user.click(form.getByRole("button", { name: "Run" }));
  };
  await user.upload(form.getByTestId("attach-input"), pdf());
  await run();
  // The folded form says what the next run sends, and the file is not in it.
  expect(await form.findByText("Next run:")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("run-form")).not.toHaveTextContent("invoice.pdf"));
  await run();
  await waitFor(() => expect(sent()).toHaveLength(2));
  expect(sent()).toEqual([{ files: [REF] }, undefined]);
  await user.click((await screen.findAllByRole("button", { name: "Run again" }, { timeout: 10_000 }))[0]);
  await waitFor(() => expect(sent()).toHaveLength(3));
  expect(sent()[2]).toEqual({ files: [REF] });
});

test("a file attached and not sent stays in sight when Run again folds the form", async () => {
  const user = userEvent.setup();
  await open("trigger.manual", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  await user.click(form.getByRole("button", { name: "Run" }));
  await user.click(await form.findByRole("button", { name: "Change input" }));
  await user.upload(form.getByTestId("attach-input"), pdf());
  await user.click(await screen.findByRole("button", { name: "Run again" }, { timeout: 10_000 }));
  expect(await form.findByText("Next run:")).toBeVisible();
  expect(form.getByText("invoice.pdf")).toBeVisible();
  // Taking it out leaves the way to attach another, with the keyboard's focus on it.
  await user.click(form.getByRole("button", { name: "Remove invoice.pdf" }));
  expect(form.getByRole("button", { name: "Attach files" })).toHaveFocus();
});

test("a start the service refuses keeps the file, and Run sends it without a second upload", async () => {
  const user = userEvent.setup();
  const { fake } = await open("trigger.manual", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  await user.upload(form.getByTestId("attach-input"), pdf());
  fake.failNext("POST", "/v1/runs", 503, "platform.unavailable");
  await user.click(form.getByRole("button", { name: "Run" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  await waitFor(() => expect(form.getByRole("button", { name: "Run" })).not.toHaveAttribute("aria-busy", "true"));
  expect(form.getByText("invoice.pdf")).toBeVisible();
  await user.click(form.getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run");
  const [refused, started] = fake.requestsTo("/v1/runs", "POST");
  expect((started.body as { input: unknown }).input).toEqual({ files: [REF] });
  expect(started.headers.get("idempotency-key")).toBe(refused.headers.get("idempotency-key"));
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
});

test("a failed upload starts no workflow run and names the file", async () => {
  const user = userEvent.setup();
  const { fake } = await open("trigger.manual", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  await user.upload(form.getByTestId("attach-input"), pdf());
  fake.failNext("POST", "/v1/files", 503, "file.storage_unavailable");
  await user.click(form.getByRole("button", { name: "Run" }));
  expect(await form.findByText("invoice.pdf was not uploaded, so the run did not start.")).toBeVisible();
  expect(form.getByText("File storage is not available right now.")).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  await waitFor(() => expect(form.getByRole("button", { name: "Run" })).not.toHaveAttribute("aria-busy", "true"));
});

test("the draft's test run is given the file instead of its trigger's sample", async () => {
  const user = userEvent.setup();
  const { fake } = await open("trigger.manual", false);
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await user.click(await screen.findByRole("tab", { name: "Run" }));
  const form = within(await screen.findByTestId("run-form"));
  await user.upload(form.getByTestId("attach-input"), pdf());
  await user.click(form.getByRole("button", { name: "Run" }));
  await waitFor(() => expect(fake.workflowTestRuns).toHaveLength(1));
  expect(fake.workflowTestRuns[0].body).toEqual({ input: { files: [REF] }, input_source: "given" });
});

test("a schedule, which its trigger starts, offers no file", async () => {
  await open("trigger.schedule", true);
  const form = within(await screen.findByTestId("run-form", {}, { timeout: 5_000 }));
  expect(form.getByRole("button", { name: "Run" })).toBeVisible();
  expect(form.queryByRole("button", { name: "Attach files" })).toBeNull();
});
