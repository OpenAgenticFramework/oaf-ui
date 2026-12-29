// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent run view (oaf-ui#16, phase 3 Task 5f) over `FakeApi`: the step trace, the answered
 * model, child runs, the limit that ended a run, approvals by tool, usage, and the runs filter.
 */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { Run } from "../../api/runs";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import { AgentTrace } from "./AgentTrace";
import PendingActions from "./PendingActions";
import RunPage from "./RunPage";
import { openRunDetails, openSteps, openTimeline } from "./runPage.testing";
import { UsageTotals } from "./UsageTotals";

const POLL = 5;

function seed(fake: FakeApi) {
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
  return fake.publishAgent({ name: "Triage bot" });
}

const steps = () => screen.findByRole("list", { name: "Steps" });

/**
 * Chooses the `n`th trace step whose words start with `name` (runs step 2): its calls, input and output are shown
 * in the right panel, once. Resolves to that panel.
 */
async function chooseTrace(name: string, n = 0): Promise<HTMLElement> {
  const list = await steps();
  const button = (await within(list).findAllByRole("button")).filter((b) => b.textContent?.startsWith(name))[n];
  if (!button) throw new Error(`no trace step ${name}`);
  fireEvent.click(button);
  await waitFor(() => expect(button).toHaveAttribute("aria-current", "true"));
  return screen.getByTestId("agent-step-panel");
}

test("trace_shows_answered_model_when_it_differs", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    steps: [
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 300 } },
      // The pinned model failed; its fallback answered, recorded as its own call (ADR 0001 rule 7).
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-2", fallback_of: "model-1", latency_ms: 410 } },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const panel = await chooseTrace("Thinking");
  const calls = await within(panel).findAllByTestId("trace-llm");
  expect(calls).toHaveLength(2);
  // Same model asked and answered: no fallback line.
  expect(within(calls[0]).queryByTestId("trace-llm-fallback")).toBeNull();
  expect(calls[0]).toHaveTextContent("answered by model-1");
  expect(within(calls[1]).getByTestId("trace-llm-fallback")).toHaveTextContent("Asked for model-1; model-2 answered instead.");
});

test("engine_without_tool_events_says_so", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [] });
  // Only the fields the trace reads of the run: no limit, so the note is the one thing to find.
  const shown = { id: runId, status: "succeeded", limit_hit: null } as unknown as Run;
  const { unmount } = await renderSignedIn(fake, () => <AgentTrace run={shown} events={[]} pollMs={POLL} optionalEvents={["run.llm_call.completed", "run.progress.reported"]} />);
  expect(await screen.findByTestId("trace-engine-note")).toHaveTextContent("This agent reports tool calls only as log lines, so they are not listed here.");
  unmount();
  // An engine that declares every optional event, or one whose descriptor is not known: no note.
  const second = await renderSignedIn(fake, () => (
    <AgentTrace run={shown} events={[]} pollMs={POLL} optionalEvents={["run.llm_call.completed", "run.tool_call.started", "run.tool_call.completed"]} />
  ));
  await screen.findByRole("heading", { name: "Steps" });
  expect(screen.queryByTestId("trace-engine-note")).toBeNull();
  second.unmount();
  await renderSignedIn(fake, () => <AgentTrace run={shown} events={[]} pollMs={POLL} />);
  await screen.findByRole("heading", { name: "Steps" });
  expect(screen.queryByTestId("trace-engine-note")).toBeNull();
});

test("child_run_visible_inside_parent", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const helper = fake.publishAgent({ name: "Lookup helper" });
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [] });
  const child = fake.plantTraceRun({ agentId: helper.id, steps: [], parentRunId: parent, awaited: true });
  // The parent's trace gains the child's start and resolution.
  const parentState = fake.runs.get(parent)!;
  parentState.events.splice(3, 0, ...[
    { ...parentState.events[0], id: "evt_c1", seq: 100, type: "run.child.started", payload: { child_run_id: child, awaited: true } },
    { ...parentState.events[0], id: "evt_c2", seq: 101, type: "run.child.resolved", payload: { child_run_id: child, outcome: "succeeded" } },
  ]);
  parentState.events.forEach((e, i) => (e.seq = i + 1));
  await renderSignedIn(fake, () => <RunPage runId={parent} pollMs={POLL} />);
  const row = await within(await steps()).findByTestId("trace-child");
  expect(row).toHaveTextContent("Child run (waited for)");
  await waitFor(() => expect(within(row).getByTestId("run-agent")).toHaveTextContent("Lookup helper"));
  // The child agent shows with its own avatar, as on its card, not a generic glyph.
  expect(within(within(row).getByTestId("agent-avatar")).getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(within(row).getByText("Done")).toBeVisible();
  expect(within(row).getByRole("link", { name: `Open ${child}` })).toHaveAttribute("href", `/runs/${child}`);
  // Chosen, the step's child run moves to the right panel: it shows in one place, not under the trace step too.
  const step = row.closest<HTMLElement>('[data-testid="run-step"]')!;
  fireEvent.click(within(step).getAllByRole("button")[0]);
  const panel = await screen.findByTestId("agent-step-panel");
  await waitFor(() => expect(within(panel).getByRole("link", { name: `Open ${child}` })).toBeVisible());
  expect(screen.getAllByRole("link", { name: `Open ${child}` })).toHaveLength(1);
  expect(screen.getAllByTestId("trace-child")).toHaveLength(1);
});

test("limit_named_on_timed_out_run", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.limit.reached", payload: { limit: "max_steps" } }], status: "timed_out", limitHit: "max_steps" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  expect(await screen.findByTestId("trace-limit")).toHaveTextContent("This run was stopped by a limit: most steps.");
});

test("tool_calls_show_input_output_and_the_outside_content_mark", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    steps: [
      { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { url: "https://example.test" }, untrusted: false, ledger_key: "k1" } },
      { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: { text: "<b>hi</b>" }, untrusted: true, ledger_key: "k1" } },
      { type: "run.input.marked_untrusted", payload: { source: "tool_result", ref: "web.fetch" } },
      { type: "run.tool_call.completed", payload: { tool_id: "knowledge.search", schema_version: 1, input: { query: "refunds" }, output: { chunks: [], text_only: true }, untrusted: false } },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  // Started and completed are one call, named from the catalogue, in the chosen step's panel ("Used web.fetch").
  const fetch = await chooseTrace("Used web.fetch");
  const tool = within(fetch).getByTestId("trace-tool");
  await waitFor(() => expect(tool).toHaveTextContent("Fetch a web page"));
  expect(within(tool).getByText("Outside content")).toBeVisible();
  // The output from the completion and the input from the start, in the one box, as text: no markup is made of it.
  expect(within(fetch).getByTestId("io-output").textContent).toContain("<b>hi</b>");
  expect(within(fetch).getByTestId("io-output").querySelector("b")).toBeNull();
  fireEvent.mouseDown(within(fetch).getByRole("tab", { name: "Input" }), { button: 0 });
  expect(within(fetch).getByTestId("io-input").textContent).toContain('"url": "https://example.test"');
  // The box is the one place for the data: the call itself shows none.
  expect(within(tool).queryByRole("button", { name: "Show details" })).toBeNull();
  const marked = await chooseTrace("Read outside content");
  expect(within(marked).getByTestId("trace-untrusted")).toHaveTextContent("A tool brought in outside content here.");
  const search = await chooseTrace("Used knowledge.search");
  expect(within(search).getByTestId("trace-text-only")).toBeVisible();
});

test("a_summary_only_run_shows_no_tool_data", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    summaryOnly: true,
    steps: [{ type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, untrusted: false } }],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const panel = await chooseTrace("Used web.fetch");
  const tool = within(panel).getByTestId("trace-tool");
  expect(within(tool).queryByRole("button", { name: "Show details" })).toBeNull();
  expect(within(panel).getByTestId("io-output")).toHaveTextContent("Data not kept");
});

test("a_waiting_approval_is_named_by_its_tool_in_both_places", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const { runId } = fake.plantWaitingRun({ agentId: agent.id, action: { tool_id: "email.send", subject: "Approve email.send" } });
  const first = await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const row = await within(await steps()).findByTestId("trace-approval");
  expect(row).toHaveTextContent("Needs you");
  await waitFor(() => expect(row).toHaveTextContent("Allow the agent to use Send an email"));
  expect(within(row).getByRole("link", { name: "Review it" })).toHaveAttribute("href", expect.stringMatching(/^\/runs\/pending\/pact_/));
  first.unmount();
  // And the pending actions list builds the same subject, not the service's English sentence.
  await renderSignedIn(fake, () => <PendingActions />);
  expect(await screen.findByText("Allow the agent to use Send an email")).toBeVisible();
  expect(screen.queryByText("Approve email.send")).toBeNull();
});

test("an_action_with_no_tool_keeps_the_service_subject", async () => {
  const fake = new FakeApi();
  fake.plantPendingAction({ kind: "workflow_approval", subject: "Send last week's summary" });
  await renderSignedIn(fake, () => <PendingActions />);
  expect(await screen.findByText("Send last week's summary")).toBeVisible();
});

test("usage_shows_this_run_and_the_tree_total", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 100, output_tokens: 10 } } }] });
  fake.plantTraceRun({ agentId: agent.id, parentRunId: parent, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 50, output_tokens: 5 } } }] });
  fake.plantTraceRun({ agentId: agent.id, parentRunId: parent, steps: [{ type: "run.engine.finished", payload: { usage: "unknown" } }] });
  await renderSignedIn(fake, () => <RunPage runId={parent} pollMs={POLL} />);
  await openRunDetails();
  expect(await screen.findByTestId("run-usage-own")).toHaveTextContent("100 tokens in, 10 out");
  const tree = await screen.findByTestId("run-usage-tree");
  expect(tree).toHaveTextContent("150 tokens in, 15 out");
  expect(tree).toHaveTextContent("(1 with unknown usage)");
  expect(screen.getByText("This run and its 3 runs in total")).toBeVisible();
});

test("a_child_the_reader_may_not_open_is_a_neutral_step", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.child.started", payload: { child_run_id: "run_not_yours", awaited: true } }] });
  await renderSignedIn(fake, () => <RunPage runId={parent} pollMs={POLL} />);
  const row = await within(await steps()).findByTestId("trace-child");
  await waitFor(() => expect(row).toHaveTextContent("A step you can't open"));
  // Nothing about it: no id, no link.
  expect(row.textContent).not.toContain("run_not_yours");
  expect(within(row).queryByRole("link")).toBeNull();
  expect(within(row).queryByTestId("agent-avatar")).toBeNull();
});

test("the_tree_total_follows_the_children_list_cursor_and_says_when_capped", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 1, output_tokens: 1 } } }] });
  for (let i = 0; i < 3; i++) fake.plantTraceRun({ agentId: agent.id, parentRunId: parent, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 10, output_tokens: 1 } } }] });
  // Two children a page: the third is on the next page, and is counted.
  const first = await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over pollMs={POLL} pageSize={2} />);
  expect(await screen.findByTestId("run-usage-tree")).toHaveTextContent("31 tokens in, 4 out");
  expect(screen.queryByTestId("run-usage-truncated")).toBeNull();
  first.unmount();
  // A cap of two runs: the total stops there and says so.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over pollMs={POLL} pageSize={2} maxTree={2} />);
  expect(await screen.findByTestId("run-usage-truncated")).toHaveTextContent("(the first 2 runs only)");
  expect(screen.getByTestId("run-usage-tree")).toHaveTextContent("21 tokens in, 3 out");  // And when one page alone holds more than the cap.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over pollMs={POLL} maxTree={2} />);
  await waitFor(() => expect(screen.getAllByTestId("run-usage-truncated")).toHaveLength(2));
});

test("the_tree_total_keeps_refreshing_while_a_child_runs", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.engine.finished", payload: { usage: { input_tokens: 5, output_tokens: 5 } } }] });
  const child = fake.plantTraceRun({ agentId: agent.id, parentRunId: parent, status: "running", steps: [] });
  await renderSignedIn(fake, () => <UsageTotals runId={parent} events={fake.runs.get(parent)!.events} over pollMs={POLL} />);
  const tree = await screen.findByTestId("run-usage-tree");
  expect(tree).toHaveTextContent("(1 still running, updating)");
  // The child finishes behind the screen; the total catches up, then stops reading.
  fake.finishTraceRun(child, [{ type: "run.engine.finished", payload: { usage: { input_tokens: 20, output_tokens: 2 } } }]);
  await waitFor(() => expect(screen.getByTestId("run-usage-tree")).toHaveTextContent("25 tokens in, 7 out"));
  expect(screen.getByTestId("run-usage-tree")).not.toHaveTextContent("still running");
  const reads = () => fake.requests.filter((r) => r.path === `/v1/runs/${child}/events`).length;
  const settledAt = reads();
  await new Promise((r) => setTimeout(r, 60));
  expect(reads()).toBe(settledAt);
});


test("a tool call the run ended under reads Stopped, not Running (oaf-ui#144, N2)", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  // The real run of the second login pass: the box stopped (exit 70) while its second fetch was out.
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    status: "failed",
    steps: [
      { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { url: "https://example.test/a" } } },
      { type: "run.tool_call.completed", payload: { tool_id: "web.fetch", schema_version: 1, output: { text: "a" } } },
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", usage: { input_tokens: 10, output_tokens: 2 } } },
      { type: "run.tool_call.started", payload: { tool_id: "web.fetch", schema_version: 1, input: { url: "https://example.test/b" } } },
      { type: "run.box.exited", payload: { reason: "exit_70" } },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const list = await openSteps();
  expect(within(await chooseTrace("Used web.fetch", 0)).getByTestId("trace-tool")).toHaveTextContent("Done");
  const last = within(await chooseTrace("Used web.fetch", 1)).getByTestId("trace-tool");
  expect(within(last).queryByText("Running")).toBeNull();
  expect(within(last).getByText("Stopped")).toBeVisible();
  expect(within(last).getByTestId("trace-tool-stopped")).toHaveTextContent("The run ended before this call finished.");
  // The step it stopped at still says so; the run's failure is the banner's to tell.
  expect(within(list).getAllByTestId("run-step").at(-1)).toHaveAttribute("data-state", "failed");
});

test("a run whose box stopped counts its usage from its model calls and words its timeline (oaf-ui#144, N3)", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  // The real run: two model calls with their usage, no `run.engine.finished`, the box stopped with exit 70.
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    status: "failed",
    steps: [
      { type: "run.run.generation_assigned", payload: { reason: "created", source: "frozen", release_generation: "sha256:6182" } },
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", usage: { input_tokens: 1002, output_tokens: 78 } } },
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", usage: { input_tokens: 26809, cached_tokens: 768, output_tokens: 8601 } } },
      { type: "run.box.exited", payload: { reason: "exit_70" } },
    ],
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await openRunDetails();
  expect(await screen.findByTestId("run-usage-own")).toHaveTextContent("27811 tokens in, 8679 out, counted from its model calls");
  const timeline = await openTimeline();
  expect(timeline).toHaveTextContent("The platform release for this run was set");
  expect(timeline).not.toHaveTextContent("run.run.generation_assigned");
  expect(timeline).toHaveTextContent("The run's workspace stopped");
  expect(timeline).toHaveTextContent("exit code 70");
  expect(timeline).not.toHaveTextContent("exit_70");
});

test("an ended run that reported no usage says so, not 'yet' (oaf-ui#144, N3)", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({ agentId: agent.id, status: "failed", steps: [{ type: "run.box.exited", payload: { reason: "exit_70" } }] });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await openRunDetails();
  expect(await screen.findByTestId("run-usage-own")).toHaveTextContent(/^Not reported$/);
});

test("a step that arrives while the page is open enters once and is said politely; the ones already there are not", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    steps: [
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 300 } },
      { type: "run.tool_call.started", payload: { tool_call_id: "tc_1", tool_id: "web.fetch" } },
      { type: "run.tool_call.completed", payload: { tool_call_id: "tc_1", tool_id: "web.fetch", status: "ok" } },
    ],
  });
  const all = fake.runs.get(runId)!.events;
  const ending = (type: string) => type === "run.run.succeeded" || type === "run.run.completed";
  const firstEvents = all.filter((e) => !e.type.startsWith("run.tool_call.") && !ending(e.type));
  const run = { id: runId, status: "running", limit_hit: null, started_at: all[0].time } as unknown as Run;
  let show: (next: typeof all) => void = () => {};
  function Holder() {
    const [events, setEvents] = useState(firstEvents);
    show = setEvents;
    return <AgentTrace run={run} events={events} pollMs={POLL} />;
  }
  await renderSignedIn(fake, () => <Holder />);
  const announce = screen.getByTestId("trace-announce");
  expect(announce).toHaveAttribute("role", "status");
  expect(announce).toHaveTextContent("");
  for (const step of screen.getAllByTestId("run-step")) expect(step).not.toHaveClass("fb-enter");

  act(() => show(all.filter((e) => !ending(e.type))));
  await waitFor(() => expect(screen.getAllByTestId("run-step").filter((s) => s.hasAttribute("data-fresh"))).toHaveLength(1));
  const fresh = screen.getAllByTestId("run-step").find((s) => s.hasAttribute("data-fresh"))!;
  expect(fresh).toHaveAttribute("data-kind", "tool");
  expect(fresh).toHaveClass("fb-enter");
  expect(announce).toHaveTextContent(/web\.fetch/);
});

test("the newest step is announced once: the same tool called again is not news", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    steps: [
      { type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 300 } },
      { type: "run.tool_call.started", payload: { tool_call_id: "tc_1", tool_id: "web.fetch" } },
      { type: "run.tool_call.completed", payload: { tool_call_id: "tc_1", tool_id: "web.fetch", status: "ok" } },
      { type: "run.tool_call.started", payload: { tool_call_id: "tc_2", tool_id: "web.fetch" } },
      { type: "run.tool_call.completed", payload: { tool_call_id: "tc_2", tool_id: "web.fetch", status: "ok" } },
    ],
  });
  const all = fake.runs.get(runId)!.events;
  const ending = (type: string) => type === "run.run.succeeded" || type === "run.run.completed";
  const second = (e: (typeof all)[number]) => (e.payload as { tool_call_id?: string }).tool_call_id === "tc_2";
  const before = all.filter((e) => !e.type.startsWith("run.tool_call.") && !ending(e.type));
  const once = all.filter((e) => !second(e) && !ending(e.type));
  const run = { id: runId, status: "running", limit_hit: null, started_at: all[0].time } as unknown as Run;
  let show: (next: typeof all) => void = () => {};
  function Holder() {
    const [events, setEvents] = useState(before);
    show = setEvents;
    return <AgentTrace run={run} events={events} pollMs={POLL} />;
  }
  await renderSignedIn(fake, () => <Holder />);
  const announce = screen.getByTestId("trace-announce");
  act(() => show(once));
  await waitFor(() => expect(announce).toHaveTextContent(/web\.fetch/));
  const heard = announce.textContent;
  // The same tool again joins the same row ("2 times"); the live line keeps its words, so nothing is said again.
  act(() => show(all.filter((e) => !ending(e.type))));
  await waitFor(() => expect(screen.getAllByTestId("run-step").at(-1)).toHaveTextContent(/times/));
  expect(announce.textContent).toBe(heard);
});

test("the newest step is said again when it becomes something else: a waiting run that is cancelled", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({
    agentId: agent.id,
    steps: [{ type: "run.llm_call.completed", payload: { provider: "prv_1", requested_model: "model-1", latency_ms: 300 } }],
  });
  const all = fake.runs.get(runId)!.events;
  const events = all.filter((e) => e.type !== "run.run.succeeded" && e.type !== "run.run.completed");
  const base = { id: runId, limit_hit: null, started_at: all[0].time, ended_at: null };
  let show: (next: Run) => void = () => {};
  function Holder() {
    const [run, setRun] = useState({ ...base, status: "running" } as unknown as Run);
    show = setRun;
    return <AgentTrace run={run} events={events} pollMs={POLL} />;
  }
  await renderSignedIn(fake, () => <Holder />);
  const announce = screen.getByTestId("trace-announce");
  // The run's last step arrives as Waiting (the "end" step)...
  act(() => show({ ...base, status: "waiting" } as unknown as Run));
  await waitFor(() => expect(announce).not.toBeEmptyDOMElement());
  const waiting = announce.textContent;
  // ...and the same step turns into Cancelled: that is news, said once more.
  act(() => show({ ...base, status: "cancelled", ended_at: all.at(-1)!.time } as unknown as Run));
  await waitFor(() => expect(announce.textContent).not.toBe(waiting));
  expect(announce).not.toBeEmptyDOMElement();
});

test("a timed-out run says its limit in one live region, not two", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.limit.reached", payload: { limit: "max_steps" } }], status: "timed_out", limitHit: "max_steps" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const sentence = "This run was stopped by a limit: most steps.";
  await screen.findByTestId("trace-limit");
  await screen.findByTestId("run-timed-out");
  // The warning at the top is the one that speaks; the trace line is there to read, not announced again.
  const live = [...document.querySelectorAll("[role=status], [role=alert], [aria-live]")].filter((node) => node.textContent?.includes(sentence));
  expect(live).toHaveLength(1);
  expect(screen.getByTestId("trace-limit")).toHaveTextContent(sentence);
});

test("a limit that ended the run is a warning whose icon tilts once, not a failure", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const runId = fake.plantTraceRun({ agentId: agent.id, steps: [{ type: "run.limit.reached", payload: { limit: "max_steps" } }], status: "timed_out", limitHit: "max_steps" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const limit = await screen.findByTestId("trace-limit");
  expect(limit).toHaveAttribute("data-tone", "warning");
  expect(limit.querySelector("svg")).toHaveClass("text-warning", "fb-tilt-once");
  // The step it stopped at is timed out in the warning tone with its own words, not failed in red (approved 7c).
  const list = screen.getByRole("list", { name: "Steps" });
  const last = within(list).getAllByTestId("run-step").at(-1)!;
  expect(last).toHaveAttribute("data-state", "timed_out");
  expect(last).toHaveTextContent("a limit stopped it here");
  const item = last.closest("li")!;
  expect(item).toHaveAttribute("data-state", "timed_out");
  expect(item).toHaveClass("text-warning");
  expect(item).not.toHaveClass("text-danger");
  expect(item).toHaveTextContent("Timed out:");
});

test("an agent run's answer starts with the agent's avatar", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "succeeded", ended: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const answer = await screen.findByTestId("run-answer");
  const head = within(answer).getByRole("heading", { level: 2, name: "Answer" }).parentElement!;
  expect(within(within(head).getByTestId("agent-avatar")).getByTestId("agent-avatar-robot")).toBeInTheDocument();
});

test("a child run of an agent the reader cannot see names it without its raw id, still with its avatar", async () => {
  const fake = new FakeApi();
  const agent = seed(fake);
  const parent = fake.plantTraceRun({ agentId: agent.id, steps: [] });
  const child = fake.plantTraceRun({ agentId: "agt_not_listed", steps: [], parentRunId: parent, awaited: true });
  const parentState = fake.runs.get(parent)!;
  parentState.events.splice(3, 0, { ...parentState.events[0], id: "evt_c1", seq: 100, type: "run.child.started", payload: { child_run_id: child, awaited: true } });
  parentState.events.forEach((e, i) => (e.seq = i + 1));
  await renderSignedIn(fake, () => <RunPage runId={parent} pollMs={POLL} />);
  const row = await within(await steps()).findByTestId("trace-child");
  await waitFor(() => expect(within(row).getByTestId("run-agent")).toHaveTextContent("An agent you can't see"));
  expect(row.textContent).not.toContain("agt_not_listed");
  expect(within(row).getByTestId("agent-avatar")).toBeInTheDocument();
});
