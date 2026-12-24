// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run on the workflow page's canvas (canvas design note, section 3) over `FakeApi`: `?run=` opens Runs and
 * draws the graph that run ran, read-only, each step in its state and in the run's words; the picker switches
 * runs and "No run" brings back the editable graph with the lock and the draft untouched; picking a run from
 * Edit moves the panel to Runs; the Runs tab's "Show on canvas"; and "Not reached" for what a run never reached.
 * Review round 1: another workflow's run or an unknown id draws nothing and says so; a run in the address wins
 * over Edit; the page follows the address when history moves it.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { e1Script, E1_GRAPH, plantE1Run } from "../../api/fake.workflowRuns";
import { navigate } from "../../shell/router";
import { queryClientOf, renderSignedIn } from "../harness";
import { tabFromUrl } from "./WorkflowCanvasPage";
import { recentRunsKey } from "../m09/recentRuns";
import WorkflowPage from "./WorkflowPage";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 30_000 });

const FAST = { lockRenewMs: 40, lockPollMs: 25, saveDelayMs: 5 };
const SLOW = { timeout: 8_000 };

/** The run's steps as the list view says them: each step's state from its meta. */
function stepStates(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const row of screen.getByTestId("canvas-run-list").querySelectorAll<HTMLElement>("[data-node]")) out[row.dataset.node!] = row.querySelector('[data-testid="run-step"]')?.getAttribute("data-state") ?? null;
  return out;
}

async function asList(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("switch", { name: "View as list" }, SLOW));
}

/** "Support intake" published twice: v1 is E1, v2 adds an `archive` step. Its runs ran on v1. */
function twoVersions(fake: FakeApi) {
  const past = plantE1Run(fake, { advance: true });
  const row = fake.workflows.row(past.workflowId)!;
  row.graph = {
    nodes: [...E1_GRAPH.nodes, { id: "archive", kind: { slug: "output.message", version: 1 }, settings: {}, position: { x: 1500, y: 0 }, mode: "per_item" }],
    edges: [...E1_GRAPH.edges, { from_node: "notify", from_port: "main", to_node: "archive", to_port: "main" }],
  } as never;
  fake.workflows.publishAsSomebody(past.workflowId);
  return past;
}

test("?run= opens Runs and draws the graph that run ran, each step in its state, with the version line and the run page", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId } = twoVersions(fake);
  window.history.pushState(null, "", `/workflows/${workflowId}?run=${runId}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await waitFor(() => expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true"), SLOW);
  const line = await screen.findByTestId("canvas-run-line", {}, SLOW);
  await waitFor(() => expect(within(line).getByTestId("canvas-run-version")).toHaveTextContent("Ran on v1 · current is v2"), SLOW);
  expect(within(line).getByRole("link", { name: "Open the run page" })).toHaveAttribute("href", `/runs/${runId}`);
  await asList(user);
  await screen.findByTestId("canvas-run-list", {}, SLOW);
  // The pinned v1 graph: no `archive`, which only v2 has.
  await waitFor(() => expect(stepStates()).toEqual({ intake: "done", triage: "done", urgent: "done", sign_off: "done", notify: "done", reply: "skipped" }), SLOW);
  const intake = screen.getByTestId("canvas-run-list").querySelector('[data-node="intake"]') as HTMLElement;
  expect(within(intake).getByText(/^Done · /)).toBeInTheDocument();
  expect(within(screen.getByTestId("canvas-run-list").querySelector('[data-node="reply"]') as HTMLElement).getByText("Skipped")).toBeInTheDocument();
  // The picker names it.
  expect(screen.getByRole("combobox", { name: /^Run on the canvas Run: Done · / })).toHaveAttribute("data-run", runId);
  // Read-only: nothing to add a step with while a run is drawn.
  expect(screen.queryByRole("button", { name: "Add step" })).toBeNull();
});

test("a run that ended early: what it never reached reads Not reached, never Skipped (oaf-ui#175), and its failure once", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const failed = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    script: [...e1Script("pact_none").slice(0, 3), { status: "failed", events: [{ type: "run.step.failed", payload: { step_id: "stp_intake", error: { code: "step.timeout", message: "The webhook body never arrived." }, will_retry: false } }, { type: "run.run.failed", payload: { reason: "run.step_failed" } }] }],
    advance: true,
  });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run&run=${failed}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await asList(user);
  await screen.findByTestId("canvas-run-list", {}, SLOW);
  await waitFor(() => expect(stepStates()).toEqual({ intake: "failed", triage: "waiting", urgent: "waiting", sign_off: "waiting", notify: "waiting", reply: "waiting" }), SLOW);
  const triage = screen.getByTestId("canvas-run-list").querySelector('[data-node="triage"]') as HTMLElement;
  expect(within(triage).getByText("Not reached")).toBeInTheDocument();
  expect(screen.queryByText("Skipped")).toBeNull();
  // The step's code in the catalogue's words; its free-text message is never shown.
  expect(screen.getByTestId("canvas-run-failure")).toHaveTextContent("Failed: The step took longer than its time limit.");
  expect(screen.getByTestId("canvas-run-failure")).not.toHaveTextContent("The webhook body never arrived.");
  // A run named with a tab keeps that tab.
  expect(screen.getByRole("tab", { name: "Run" })).toHaveAttribute("aria-selected", "true");
});

test("a code step that raised: the run line says it in words, with the exception type only when the event has a valid one, and links to the step's timeline row", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const plant = (error: Record<string, unknown>) =>
    fake.plantWorkflowRun({
      workflowId,
      version: 1,
      script: [...e1Script("pact_none").slice(0, 3), { status: "failed", events: [{ type: "run.step.failed", payload: { step_id: "stp_intake", error, will_retry: false } }, { type: "run.run.failed", payload: { reason: "run.step_failed" } }] }],
      advance: true,
    });
  const typed = plant({ code: "step.code_error", message: "KeyError: 'city'", details: { exception_type: "KeyError" } });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run&run=${typed}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await asList(user);
  const line = await screen.findByTestId("canvas-run-line", {}, SLOW);
  await waitFor(() => expect(within(line).getByTestId("canvas-run-failure")).toHaveTextContent("Failed: The code in this step raised an error. Error type: KeyError"), SLOW);
  expect(within(line).getByRole("link", { name: "Show in timeline" })).toHaveAttribute("href", `/runs/${typed}?step=stp_intake`);
  // Without a structured type (only the free message names one): the words alone.
  const plain = plant({ code: "step.code_error", message: "KeyError: 'city'" });
  act(() => navigate(`/workflows/${workflowId}?tab=run&run=${plain}`));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", plain), SLOW);
  await waitFor(() => expect(screen.getByTestId("canvas-run-failure")).toHaveTextContent(/^Failed: The code in this step raised an error\.$/), SLOW);
  expect(screen.getByRole("link", { name: "Show in timeline" })).toHaveAttribute("href", `/runs/${plain}?step=stp_intake`);
  // Another kind of step failure has no link.
  const timeout = plant({ code: "step.timeout", message: "slow" });
  act(() => navigate(`/workflows/${workflowId}?tab=run&run=${timeout}`));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", timeout), SLOW);
  await waitFor(() => expect(screen.getByTestId("canvas-run-failure")).toHaveTextContent("Failed: The step took longer than its time limit."), SLOW);
  expect(screen.queryByRole("link", { name: "Show in timeline" })).toBeNull();
});

test("the picker switches runs, and No run brings back the editable graph with the lock and the draft untouched", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId: first } = plantE1Run(fake, { advance: true });
  const { runId: waiting } = plantE1Run(fake, { advance: true, until: "waiting", workflowId });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=edit`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  // Editing: Edit takes the next version's lock silently.
  await waitFor(() => expect(fake.workflows.locks.get(workflowId)?.holder).toBe(fake.me.user_id), SLOW);
  await screen.findByRole("button", { name: "Add step" }, SLOW);
  const revision = fake.workflows.row(workflowId)!.revision;

  // Picking a run from Edit moves the panel to Runs, and the address names it.
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await screen.findByRole("option", { name: /Done/ }, SLOW));
  await waitFor(() => expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true"));
  expect(new URLSearchParams(window.location.search).get("run")).toBe(first);
  expect(await screen.findByTestId("canvas-run-line", {}, SLOW)).toHaveAttribute("data-run", first);

  // Another run.
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await screen.findByRole("option", { name: /Needs you/ }, SLOW));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", waiting));
  expect(new URLSearchParams(window.location.search).get("run")).toBe(waiting);
  await asList(user);
  await waitFor(() => expect(stepStates().sign_off).toBe("waiting_for_person"), SLOW);
  const signOff = screen.getByTestId("canvas-run-list").querySelector('[data-node="sign_off"]') as HTMLElement;
  expect(within(signOff).getByText(/^Needs you/)).toBeInTheDocument();
  expect(within(signOff).getByRole("link", { name: "Answer it" })).toHaveAttribute("href", expect.stringMatching(/^\/runs\/pending\//));

  // No run: the editable graph, the lock still held and the draft not written by any of it.
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await screen.findByRole("option", { name: "No run (design)" }, SLOW));
  await waitFor(() => expect(screen.queryByTestId("canvas-run-line")).toBeNull());
  expect(new URLSearchParams(window.location.search).get("run")).toBeNull();
  expect(screen.getByRole("combobox", { name: "Run on the canvas Run: none" })).toBeInTheDocument();
  const tools = screen.getByRole("group", { name: "Canvas tools" });
  expect(await within(tools).findByRole("button", { name: "Add step" }, SLOW)).toBeEnabled();
  expect(fake.workflows.locks.get(workflowId)?.holder).toBe(fake.me.user_id);
  expect(fake.workflows.row(workflowId)!.revision).toBe(revision);
});

test("Runs opened with no run named draws the latest; a row's Show on canvas draws that one and keeps the panel open", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId: older } = plantE1Run(fake, { advance: true });
  const { runId: latest } = plantE1Run(fake, { advance: true, until: "waiting", workflowId });
  // The newest first: the fake orders by start, so the later one is moved a little later.
  fake.runs.get(latest)!.run.started_at = new Date(Date.now() + 1000).toISOString();
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=runs`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", latest), SLOW);
  // The default is not written into the address: only a run picked is.
  expect(new URLSearchParams(window.location.search).get("run")).toBeNull();

  const runs = await screen.findByTestId("workflow-runs", {}, SLOW);
  const row = await waitFor(() => {
    const found = runs.querySelector<HTMLElement>(`[data-run-id="${older}"]`);
    expect(found).not.toBeNull();
    return found!;
  }, SLOW);
  const show = within(row).getByRole("button", { name: "Show on canvas" });
  expect(show).toHaveAttribute("aria-pressed", "false");
  await user.click(show);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", older));
  expect(show).toHaveAttribute("aria-pressed", "true");
  expect(new URLSearchParams(window.location.search).get("run")).toBe(older);
  expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("workflow-runs")).toBeVisible();

  // Leaving Runs keeps a run picked; Run with none picked would draw none.
  await user.click(screen.getByRole("tab", { name: "Run" }));
  expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", older);
});

test("with no run named and Run open, nothing is drawn: the graph as it is, and All runs opens Runs", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await screen.findByRole("combobox", { name: "Run on the canvas Run: none" }, SLOW);
  expect(screen.queryByTestId("canvas-run-line")).toBeNull();
  await user.click(screen.getByRole("button", { name: "All runs" }));
  await waitFor(() => expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true"));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runId), SLOW);
});

for (const what of ["another workflow's run", "an unknown run"] as const) {
  test(`?run= naming ${what} draws nothing, says so, keeps the picker on none and Add step there`, async () => {
    const user = userEvent.setup();
    const fake = new FakeApi();
    const { workflowId } = plantE1Run(fake, { advance: true });
    const other = plantE1Run(fake, { advance: true }).runId;
    const runId = what === "an unknown run" ? "run_nope" : other;
    window.history.pushState(null, "", `/workflows/${workflowId}?run=${runId}`);
    await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
    const notice = await screen.findByTestId("canvas-run-refused", {}, SLOW);
    if (runId === other) {
      expect(notice).toHaveTextContent("This run is of another workflow.");
      expect(within(notice).getByRole("link", { name: "Open the run page" })).toHaveAttribute("href", `/runs/${other}`);
    } else expect(notice).toHaveTextContent("We can't find this run, or you can't open it.");
    expect(screen.queryByTestId("canvas-run-line")).toBeNull();
    expect(screen.queryByTestId("canvas-run")).toBeNull();
    const picker = screen.getByRole("combobox", { name: "Run on the canvas Run: none" });
    const tools = screen.getByRole("group", { name: "Canvas tools" });
    expect(await within(tools).findByRole("button", { name: "Add step" }, SLOW)).toBeInTheDocument();
    // Not offered in the list: this workflow's own run and No run.
    await user.click(picker);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2), SLOW);
    expect(document.querySelector(`[role="option"][data-run="${runId}"]`)).toBeNull();
  });
}

test("a run in the address wins over Edit: ?tab=edit&run= opens Runs with the run drawn", async () => {
  expect(tabFromUrl("?tab=edit&run=run_1")).toBe("runs");
  expect(tabFromUrl("?run=run_1")).toBe("runs");
  expect(tabFromUrl("?tab=run&run=run_1")).toBe("run");
  expect(tabFromUrl("?tab=edit")).toBe("edit");
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=edit&run=${runId}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runId), SLOW);
  expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
});

test("the page follows the address when history moves it: a link to another run, then back", async () => {
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await screen.findByRole("combobox", { name: "Run on the canvas Run: none" }, SLOW);
  act(() => navigate(`/workflows/${workflowId}?tab=runs&run=${runId}`));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runId), SLOW);
  expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true");
  act(() => window.history.back());
  await waitFor(() => expect(screen.queryByTestId("canvas-run-line")).toBeNull(), SLOW);
  expect(screen.getByRole("tab", { name: "Run" })).toHaveAttribute("aria-selected", "true");
});

/** The run states the list view's rows show (`StatusBadge`s inside the steps). */
const listStates = () => [...document.querySelectorAll<HTMLElement>("[data-node] [data-state]")].map((el) => el.getAttribute("data-state"));

test("a run started from Run puts a picked run away, and No run hides Run's marks too (review-196 P2-1, P3-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?run=${runId}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", runId), SLOW);
  // Run starts a new run: the picked one is put away, in the page and in the address, and Run's run is drawn.
  await user.click(screen.getByRole("tab", { name: "Run" }));
  const form = await screen.findByTestId("run-form", {}, SLOW);
  await user.click(within(form).getByRole("button", { name: "Run" }));
  // (A webhook trigger's run starts through the trigger, not `POST /v1/runs`: wait for the live card.)
  await screen.findByTestId("live-run", {}, SLOW);
  await waitFor(() => expect(screen.queryByTestId("canvas-run-line")).toBeNull(), SLOW);
  expect(new URLSearchParams(window.location.search).get("run")).toBeNull();
  // The picker names Run's run, which is not the one picked before.
  await waitFor(() => expect(screen.getByRole("combobox", { name: /^Run on the canvas Run: / })).not.toHaveAttribute("data-run", runId), SLOW);
  expect(screen.getByRole("combobox", { name: /^Run on the canvas Run: / })).toHaveAttribute("data-run");
  await asList(user);
  await waitFor(() => expect(listStates().length).toBeGreaterThan(0), SLOW);
  // "No run (design)": no run at all on the canvas, Run's own included.
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await screen.findByRole("option", { name: "No run (design)" }));
  await waitFor(() => expect(listStates()).toEqual([]), SLOW);
  expect(screen.getByRole("combobox", { name: "Run on the canvas Run: none" })).not.toHaveAttribute("data-run");

  // After "No run", a new run from Run is drawn again (decision 21: Run's latest run marks its path).
  const before = screen.getAllByTestId("live-run").length;
  await user.click(within(screen.getByTestId("run-form")).getByRole("button", { name: "Run" }));
  await waitFor(() => expect(screen.getByRole("combobox", { name: /^Run on the canvas Run: / })).toHaveAttribute("data-run"), SLOW);
  await waitFor(() => expect(listStates().length).toBeGreaterThan(0), SLOW);
  expect(screen.getAllByTestId("live-run").length).toBeGreaterThanOrEqual(before);
});

test("a run picked while Run follows its own stays picked as Run's run moves on (same id: no new run)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId, runId: older } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const form = await screen.findByTestId("run-form", {}, SLOW);
  // Run waits, saying why, while the published version's triggers are read.
  await waitFor(() => expect(within(form).getByRole("button", { name: "Run" })).not.toHaveAttribute("aria-disabled"), SLOW);
  await user.click(within(form).getByRole("button", { name: "Run" }));
  await screen.findByTestId("live-run", {}, SLOW);
  // Pick the older run while Run's own keeps going.
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await waitFor(() => {
    const option = document.querySelector<HTMLElement>(`[role="option"][data-run="${older}"]`);
    expect(option).not.toBeNull();
    return option!;
  }, SLOW));
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", older), SLOW);
  // Run's run moves on (more reads of the same run): the pick and the address stay.
  const live = screen.getByTestId("live-run");
  await waitFor(() => expect(live.querySelector("[data-run-status]")?.getAttribute("data-run-status")).not.toBe("queued"), SLOW);
  await act(() => new Promise((done) => setTimeout(done, 200)));
  expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", older);
  expect(new URLSearchParams(window.location.search).get("run")).toBe(older);
});

test("Runs with nothing picked: a newer run keeps the one drawn on the canvas while it is read, then draws it", async () => {
  const fake = new FakeApi();
  const { workflowId, runId: first } = plantE1Run(fake, { advance: true });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=runs`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", first), SLOW);

  // A newer run of the workflow, whose own read is held for a while.
  const { runId: newer } = plantE1Run(fake, { advance: true, workflowId });
  fake.runs.get(newer)!.run.started_at = new Date(Date.now() + 1000).toISOString();
  let release!: () => void;
  const gate = new Promise<void>((go) => (release = go));
  fake.on("GET", `/v1/runs/${newer}`, async (req) => {
    await gate;
    return fake.answerUnheld(req);
  }, 10);
  await act(() => queryClientOf(fake).invalidateQueries({ queryKey: recentRunsKey({ workflowId }) }));
  await waitFor(() => expect(screen.getByRole("combobox", { name: /^Run on the canvas/ })).toHaveAttribute("data-run", newer), SLOW);
  // Still the first run on the canvas, never "Reading the run…".
  expect(screen.queryByText("Reading the run…")).toBeNull();
  expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", first);
  release();
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run", newer), SLOW);
});

test("?run= naming a run this person may not open says the same as an unknown one", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const body = { error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_1" } };
  fake.on("GET", "/v1/runs/run_hidden", () => new Response(JSON.stringify(body), { status: 403, headers: { "content-type": "application/json" } }), Infinity);
  window.history.pushState(null, "", `/workflows/${workflowId}?run=run_hidden`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const notice = await screen.findByTestId("canvas-run-refused", {}, SLOW);
  expect(notice).toHaveAttribute("data-reason", "missing");
  expect(notice).toHaveTextContent("We can't find this run, or you can't open it.");
  expect(notice).not.toHaveTextContent("permission");

  // The picker says "No run", and choosing it is still heard: the notice goes, and so does ?run=.
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: /^Run on the canvas/ }));
  await user.click(await screen.findByRole("option", { name: "No run (design)" }));
  await waitFor(() => expect(screen.queryByTestId("canvas-run-refused")).toBeNull(), SLOW);
  expect(new URL(window.location.href).searchParams.get("run")).toBeNull();
});

test("?run= refused for another reason (two-factor enrolment needed) says so, not that the run is unknown", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const body = { error: { code: "auth.two_factor_enrolment_required", message: "x", message_key: "errors.auth.two_factor_enrolment_required", details: {}, request_id: "req_1" } };
  fake.on("GET", "/v1/runs/run_guarded", () => new Response(JSON.stringify(body), { status: 403, headers: { "content-type": "application/json" } }), Infinity);
  window.history.pushState(null, "", `/workflows/${workflowId}?run=run_guarded`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  const notice = await screen.findByTestId("canvas-run-refused", {}, SLOW);
  expect(notice).toHaveAttribute("data-reason", "error");
  expect(notice).not.toHaveTextContent("We can't find this run");
});

test("a run stopped by a limit is a warning on the run line, not a failure, and the line says it politely", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const stopped = fake.plantWorkflowRun({
    workflowId,
    version: 1,
    script: [...e1Script("pact_none").slice(0, 3), { status: "timed_out", events: [{ type: "run.limit.reached", payload: { limit: "max_run_time" } }, { type: "run.run.timed_out", payload: { limit: "max_run_time" } }] }],
    advance: true,
  });
  window.history.pushState(null, "", `/workflows/${workflowId}?tab=run&run=${stopped}`);
  await renderSignedIn(fake, () => <WorkflowPage workflowId={workflowId} {...FAST} />);
  await asList(user);
  await screen.findByTestId("canvas-run-list", {}, SLOW);
  await waitFor(() => expect(screen.getByTestId("canvas-run-line")).toHaveAttribute("data-run-status", "timed_out"), SLOW);
  const line = await screen.findByTestId("canvas-run-failure", {}, SLOW);
  expect(line).toHaveAttribute("data-tone", "warning");
  expect(line).toHaveClass("text-warning");
  expect(line).toHaveTextContent("Stopped by a limit: longest run time");
  expect(screen.getByTestId("canvas-run-said")).toHaveAttribute("role", "status");
  expect(screen.getByTestId("canvas-run-said")).toHaveTextContent("Stopped by a limit: longest run time");
});
