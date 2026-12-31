// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Run feedback (proposal v1 sections 2, 4.2 and 4.3): the starting card and its slow-start line, the
 * run's own status words in both languages, the activity line, and the live card's announcements.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_RUN_ANSWER, FakeApi } from "../../api/fake";
import { e1Script, plantE1Run } from "../../api/fake.workflowRuns";
import { RUN_STATUSES, type Run, type RunEvent, type RunStatus } from "../../api/runs";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import { renderScreen, renderSignedIn } from "../harness";
import { LiveReadState, LiveRunCard, RunActivity, runCardLook, RunStarting, waitingSinceOf } from "./LiveRun";
import { RunStatusBadge } from "./runStatus";

afterEach(() => vi.useRealTimers());

// Time is the subject here: the slow-start line comes at `slowAfterMs`, and the announcement 50 ms after
// what it says. On the real clock a loaded runner could pass 150 ms before the first look at the card.
test("the_starting_card_says_starting_announces_it_and_says_when_the_start_is_slow", () => {
  vi.useFakeTimers();
  renderScreen(new FakeApi(), () => <RunStarting slowAfterMs={150} />);
  const pass = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  const card = screen.getByTestId("run-starting");
  expect(card).toHaveTextContent("Starting");
  // Not busy: a busy card would let a screen reader hold back its own announcement.
  expect(card).not.toHaveAttribute("aria-busy");
  // Working A: the sweeping ring on the card and the 20 px spinner with the word, in the activity tone.
  expect(card).toHaveClass("fb-sweep-ring");
  expect(within(card).getByTestId("run-working")).toHaveClass("text-activity");
  expect(within(card).getByTestId("run-announce")).toBeEmptyDOMElement();
  pass(50);
  expect(within(card).getByTestId("run-announce")).toHaveTextContent("Run started");
  pass(99);
  expect(screen.queryByTestId("run-slow-start")).toBeNull();
  pass(1);
  expect(screen.getByTestId("run-slow-start")).toHaveTextContent("Starting is taking longer than usual.");
  // Slow is news, said in the info look: an icon and the words, not a problem.
  expect(screen.getByTestId("run-slow-start")).toHaveAttribute("data-tone", "info");
  pass(50);
  expect(within(card).getByTestId("run-announce")).toHaveTextContent("Starting is taking longer than usual.");
});

test("every_run_status_has_its_own_word_in_english_and_spanish_and_never_colour_alone", async () => {
  expect(en.runs.status).toEqual({
    queued: "Queued",
    starting: "Starting",
    running: "Working",
    waiting: "Needs you",
    succeeded: "Done",
    failed: "Failed",
    cancelled: "Cancelled",
    timed_out: "Timed out",
  });
  expect(es.runs.status).toEqual({
    queued: "En cola",
    starting: "Preparando",
    running: "Trabajando",
    waiting: "Te necesita",
    succeeded: "Lista",
    failed: "Falló",
    cancelled: "Cancelada",
    timed_out: "Tiempo agotado",
  });
  const fake = new FakeApi();
  await renderSignedIn(fake, () => (
    <ul>
      {RUN_STATUSES.map((s) => (
        <li key={s} data-testid={`badge-${s}`}>
          <RunStatusBadge status={s} />
        </li>
      ))}
    </ul>
  ));
  const words = RUN_STATUSES.map((s) => screen.getByTestId(`badge-${s}`).textContent);
  expect(new Set(words).size).toBe(RUN_STATUSES.length);
  for (const s of RUN_STATUSES) {
    const badge = screen.getByTestId(`badge-${s}`);
    // An icon and a word on every badge, whatever its colour.
    expect(badge.querySelector("[data-icon]")).not.toBeNull();
    expect(badge.textContent).toBe(en.runs.status[s as RunStatus]);
  }
});

function run(status: RunStatus, extra: Partial<Run> = {}): Run {
  return { id: "run_1", status, started_at: "2026-01-01T00:00:00Z", ended_at: null, ...extra } as Run;
}
function ev(seq: number, type: string, payload: Record<string, unknown> = {}): RunEvent {
  return { id: `e${seq}`, run_id: "run_1", epoch: 1, seq, type, time: "2026-01-01T00:00:00Z", actor: { kind: "system", id: "m09" }, payload, schema_version: 1, scope: "tenant", tenant_id: null };
}

test("the_activity_line_says_what_a_working_run_is_doing_now", async () => {
  const cases: [string, Run, RunEvent[]][] = [
    ["thinking", run("running"), [ev(1, "run.llm_call.started")]],
    ["tool", run("running"), [ev(1, "run.llm_call.started"), ev(2, "run.llm_call.completed"), ev(3, "run.tool_call.started", { tool_id: "web_search" })]],
    ["closed", run("running"), [ev(3, "run.tool_call.started", { tool_id: "web_search" }), ev(4, "run.tool_call.completed", { tool_id: "web_search" })]],
    ["queued", run("queued"), []],
    ["done", run("succeeded", { ended_at: "2026-01-01T00:00:12Z" }), []],
    ["failed", run("failed"), []],
  ];
  const fake = new FakeApi();
  await renderSignedIn(fake, () => (
    <ul>
      {cases.map(([name, r, events]) => (
        <li key={name} data-testid={name}>
          <RunActivity run={r} events={events} />
        </li>
      ))}
    </ul>
  ));
  // A gerund that goes on is followed by the moving dots (ThinkingDots, hidden from assistive tech).
  expect(screen.getByTestId("thinking")).toHaveTextContent("Thinking...");
  expect(screen.getByTestId("tool")).toHaveTextContent("Using web_search...");
  expect(screen.getByTestId("closed")).toHaveTextContent("Working on it...");
  for (const name of ["thinking", "tool", "closed"]) expect(screen.getByTestId(name).querySelector("[data-thinking-dots]")).not.toBeNull();
  expect(screen.getByTestId("queued").querySelector("[data-thinking-dots]")).toBeNull();
  expect(screen.getByTestId("queued")).toHaveTextContent("Waiting for a free slot.");
  expect(screen.getByTestId("done")).toHaveTextContent("Took 12 seconds.");
  // Why a run failed is the alert's to say, once; the activity line says nothing.
  expect(screen.getByTestId("failed")).toBeEmptyDOMElement();
});

test("the_live_card_follows_the_run_over_the_stream_and_announces_the_answer", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("succeeded"), { timeout: 8000 });
  expect(within(card).getByTestId("run-answer")).toHaveTextContent(FAKE_RUN_ANSWER);
  expect(card).not.toHaveAttribute("aria-busy");
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("Answer ready"));
  expect(within(card).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", `/runs/${runId}`);
});

test("the_live_card_draws_a_markdown_answer_with_the_run_pages_renderer_its_headings_under_the_cards_h3", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const source = "# Today\n\nThree **stories**, from [the wire](https://news.example.test) and [not this](javascript:alert(1)).\n\n- one\n- two\n\n<b>raw</b>";
  for (const step of fake.runs.get(runId)!.script) for (const e of step.events) if (e.type === "run.output.produced") e.payload.answer = source;
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(within(card).getByTestId("run-answer-markdown")).toHaveAttribute("data-markdown", "ready"), { timeout: 8000 });
  const answer = within(card).getByTestId("run-answer");
  expect(within(answer).getByRole("heading", { level: 3, name: "Answer" })).toBeVisible();
  expect(within(answer).getByRole("heading", { level: 4, name: "Today" })).toBeVisible();
  expect(answer.querySelector("strong")).toHaveTextContent("stories");
  expect(within(answer).getAllByRole("listitem")).toHaveLength(2);
  const links = within(answer).getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAttribute("href", "https://news.example.test/");
  expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
  expect(answer.querySelector("b")).toBeNull();
  expect(answer).toHaveTextContent("<b>raw</b>");
});

test("a_failed_run_on_the_live_card_says_why_once", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ outcome: "failed" });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("failed"), { timeout: 8000 });
  expect(within(card).getAllByRole("alert")).toHaveLength(1);
  expect(within(card).getByText("Failed")).toBeVisible();
});

test("a_waiting_run_on_the_live_card_says_since_when_instead_of_a_clock", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const { runId } = fake.plantWaitingRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("waiting"));
  const since = await within(card).findByTestId("run-waiting-since");
  expect(since).toHaveTextContent(/^Waiting since /);
  expect(since.getAttribute("dateTime")).toBe(waitingSinceOf(fake.runs.get(runId)!.events as RunEvent[]));
  expect(within(card).queryByText(/^\d+ s$/)).toBeNull();
});

test("waiting_since_is_the_latest_request_or_else_the_latest_event", () => {
  const at = (type: string, time: string) => ({ type, time }) as RunEvent;
  expect(waitingSinceOf([])).toBeNull();
  expect(waitingSinceOf([at("run.run.started", "2026-12-14T10:00:00Z"), at("run.pending_action.created", "2026-12-14T10:01:00Z"), at("run.log", "2026-12-14T10:02:00Z")])).toBe("2026-12-14T10:01:00Z");
  expect(waitingSinceOf([at("run.run.started", "2026-12-14T10:00:00Z"), at("run.log", "2026-12-14T10:02:00Z")])).toBe("2026-12-14T10:02:00Z");
});

// ---- feedback states (approved 2026-12-20): the card's look is LiveRun's alone ---------------------------

test("a_working_run_card_wears_the_sweeping_ring_and_the_20px_spinner_then_its_done_check_draws_in", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  fake.holdRuns = true;
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  // Held: queued, the system working on it. The ring, and the hourglass turning slowly in the activity tone.
  await waitFor(() => expect(within(card).getByTestId("run-working")).toHaveAttribute("data-run-status", "queued"));
  expect(card).toHaveAttribute("data-look", "working");
  expect(card).toHaveClass("fb-sweep-ring");
  const working = within(card).getByTestId("run-working");
  expect(working).toHaveTextContent("Queued");
  expect(working.querySelector("svg")).toHaveClass("size-icon-md", "fb-spin-slow");
  fake.holdRuns = false;
  // Done while the card watched: the plain card's neutral border, and the badge draws its check in with one ring.
  await waitFor(() => expect(card).toHaveAttribute("data-look", "done"), { timeout: 8000 });
  expect(card).not.toHaveClass("fb-sweep-ring");
  expect(card).toHaveClass("border-border");
  const badge = card.querySelector('[data-state="done"]');
  expect(badge).toHaveAttribute("data-arrived");
  expect(badge).toHaveClass("fb-ring-once");
});

test("a_card_that_opens_on_a_run_long_over_stays_still", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ ended: true });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "done"));
  expect(card.querySelector('[data-state="done"]')).not.toHaveAttribute("data-arrived");
});

test("a_timed_out_run_is_a_warning_that_names_its_limit_and_offers_try_again_only_with_a_way_to", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ outcome: "timed_out" });
  let tries = 0;
  let release!: () => void;
  const onTryAgain = () => {
    tries += 1;
    return new Promise<void>((resolve) => (release = resolve));
  };
  const { unmount } = await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} onTryAgain={onTryAgain} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "timed_out"), { timeout: 8000 });
  expect(card).toHaveClass("border-border");
  const warning = within(card).getByTestId("run-timed-out");
  expect(warning).toHaveAttribute("data-tone", "warning");
  // A note in the card: the card's one status line says the limit, the warning does not say it again.
  expect(warning).toHaveAttribute("role", "note");
  expect(warning).toHaveTextContent("This run was stopped by a limit: longest run time.");
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("This run was stopped by a limit: longest run time."));
  // A limit is not a failure: no alert in the card.
  expect(within(card).queryByRole("alert")).toBeNull();
  const again = within(warning).getByRole("button", { name: "Try again" });
  await act(async () => again.click());
  expect(tries).toBe(1);
  // Busy until the new start settles: one press, one try.
  await waitFor(() => expect(within(warning).getByTestId("run-timed-out-again")).toHaveAttribute("aria-busy", "true"));
  await act(async () => within(warning).getByTestId("run-timed-out-again").click());
  expect(tries).toBe(1);
  await act(async () => release());
  await waitFor(() => expect(within(warning).getByTestId("run-timed-out-again")).not.toHaveAttribute("aria-busy"));
  unmount();
  // Without a way to try again, the warning offers none.
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const plain = await screen.findByTestId("run-timed-out");
  expect(within(plain).queryByRole("button")).toBeNull();
});

test("a_run_that_comes_to_need_a_person_says_so_in_words", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const { runId } = fake.plantWaitingRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "needs_you"));
  expect(card).toHaveClass("border-border");
  await waitFor(() => expect(within(card).getByTestId("run-announce")).toHaveTextContent("Needs you: this run is waiting for your answer."));
});

test("a_workflow_card_waiting_on_its_agent_steps_approval_answers_it_in_the_card", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { until: "waiting", advance: true });
  const workflowRun = fake.plantWorkflowRun({ workflowId, version: 1, script: e1Script("pact_none").slice(0, 4), advance: true });
  // The request belongs to the agent step's run (oaf-ui#157), not to the workflow's.
  const { runId: stepRun, actionId } = fake.plantWaitingRun();
  Object.assign(fake.runs.get(stepRun)!.run, { parent_run_id: workflowRun, root_run_id: workflowRun, awaited: true, started_by: { kind: "run", id: workflowRun } });
  await renderSignedIn(fake, () => <LiveRunCard runId={workflowRun} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "needs_you"));
  const asked = await within(card).findByTestId("run-needs-you");
  expect(asked).toHaveAttribute("data-action", actionId);
  expect(await within(asked).findByRole("button", { name: "Approve" })).toBeEnabled();
});

test("reconnecting_is_drawn_in_the_offline_look_and_a_dropped_stream_says_live_updates_paused", async () => {
  type Read = Parameters<typeof LiveReadState>[0];
  let set!: (next: Read) => void;
  function Probe() {
    const [read, setRead] = useState<Read>({ retrying: true, offline: true, transport: "stream", over: false, pollMs: 1000 });
    set = setRead;
    return <LiveReadState {...read} />;
  }
  await renderSignedIn(new FakeApi(), () => <Probe />);
  const line = screen.getByTestId("run-reconnecting");
  expect(line).toHaveAttribute("role", "status");
  expect(line).toHaveAttribute("data-tone", "offline");
  expect(line).toHaveClass("text-offline");
  // The turning refresh icon and its still twin of another shape, shown under reduced motion.
  expect(line.querySelector("[data-reconnecting]")).toHaveClass("fb-spin-slow", "motion-reduce:hidden");
  expect(line.querySelector("[data-static-twin]")).toHaveClass("motion-reduce:inline");
  // A read that failed but reached somebody: reconnecting, in the muted look.
  act(() => set({ retrying: true, offline: false, transport: "stream", over: false, pollMs: 1000 }));
  expect(screen.getByTestId("run-reconnecting")).not.toHaveAttribute("data-tone");
  // The stream fell back to the poll after that drop: paused, with how often it looks.
  act(() => set({ retrying: false, offline: false, transport: "poll", over: false, pollMs: 1000 }));
  expect(screen.queryByTestId("run-reconnecting")).toBeNull();
  expect(screen.getByTestId("run-live-paused")).toHaveTextContent("Live updates paused. Checking for news every 1 s.");
  // Over: nothing more to update.
  act(() => set({ retrying: false, offline: false, transport: "poll", over: true, pollMs: 1000 }));
  expect(screen.queryByTestId("run-live-paused")).toBeNull();
});

test("a_stream_never_served_is_no_pause", async () => {
  await renderSignedIn(new FakeApi(), () => <LiveReadState retrying={false} offline={false} transport="poll" over={false} pollMs={1000} />);
  expect(screen.queryByTestId("run-live-paused")).toBeNull();
});

test("the_card_look_for_each_status", () => {
  const r = (status: RunStatus) => run(status);
  expect(runCardLook(undefined, undefined)).toBe("working");
  for (const status of ["queued", "starting", "running"] as const) expect(runCardLook(r(status), undefined)).toBe("working");
  expect(runCardLook(r("waiting"), "step")).toBe("working");
  expect(runCardLook(r("waiting"), "person")).toBe("needs_you");
  expect(runCardLook(r("waiting"), "conversation")).toBe("idle");
  expect(runCardLook(r("succeeded"), undefined)).toBe("done");
  expect(runCardLook(r("failed"), undefined)).toBe("failed");
  expect(runCardLook(r("timed_out"), undefined)).toBe("timed_out");
  expect(runCardLook(r("cancelled"), undefined)).toBe("idle");
});

// ---- one status line (approved 2026-12-22): the card is never busy and speaks once per change ----

/**
 * Each text a live region came to hold, in order, one entry per change of the page under it: what a screen
 * reader would hear from it. Emptying it says nothing.
 */
function listen(region: Element): string[] {
  const heard: string[] = [];
  const note = () => {
    const text = region.textContent ?? "";
    if (text !== "") heard.push(text);
  };
  new MutationObserver(note).observe(region, { childList: true, subtree: true, characterData: true });
  note();
  return heard;
}

/** Whether `card` ever carried `aria-busy` while it was watched. */
function watchBusy(card: Element): () => boolean {
  let busy = card.hasAttribute("aria-busy");
  new MutationObserver(() => (busy ||= card.hasAttribute("aria-busy"))).observe(card, { attributes: true, attributeFilter: ["aria-busy"] });
  return () => busy;
}

/** The card's live regions, leaving out the answer a person gives in it (its own "Approved." line). */
const liveRegionsOf = (card: Element) =>
  [...card.querySelectorAll('[role="status"], [role="alert"], [aria-live]')].filter((el) => el.closest('[data-testid="run-needs-you"]') === null);

test("a_working_card_is_never_busy_and_its_one_status_line_says_each_change_once", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  // Held at Queued until the line is on the page and has said it, then let go a step a read.
  fake.holdRuns = true;
  const runId = fake.plantRun({ outcome: "tools" });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  const everBusy = watchBusy(card);
  const line = within(card).getByTestId("run-announce");
  const heard = listen(line);
  await waitFor(() => expect(line).toHaveTextContent("Status: Queued"));
  fake.holdRuns = false;
  await waitFor(() => expect(card).toHaveAttribute("data-look", "done"), { timeout: 8000 });
  await waitFor(() => expect(line).toHaveTextContent("Answer ready"));
  expect(everBusy()).toBe(false);
  // One live region in the card: the line. The rest are words to read.
  expect(liveRegionsOf(card)).toEqual([line]);
  // The run's states and its steps as they came, each once, and nothing said twice.
  expect(heard).toContain("Status: Working");
  expect(heard.some((said) => said.startsWith("Now: "))).toBe(true);
  expect(heard.at(-1)).toBe("Answer ready");
  expect(new Set(heard).size).toBe(heard.length);
});

test("a_card_waiting_on_a_person_is_not_busy_and_says_so_once", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const { runId } = fake.plantWaitingRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  const everBusy = watchBusy(card);
  const line = within(card).getByTestId("run-announce");
  const heard = listen(line);
  await waitFor(() => expect(card).toHaveAttribute("data-look", "needs_you"));
  await waitFor(() => expect(line).toHaveTextContent("Needs you: this run is waiting for your answer."));
  // The poll goes on while it waits: nothing more is said.
  const before = heard.length;
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(heard.length).toBe(before);
  expect(card).not.toHaveAttribute("aria-busy");
  expect(everBusy()).toBe(false);
  expect(liveRegionsOf(card)).toEqual([line]);
  // Said once in any words: not "Status: Needs you" first while what it waits on is still being read.
  expect(heard.filter((said) => said.includes("Needs you"))).toHaveLength(1);
});

test("reconnecting_on_the_card_is_said_by_its_one_line_not_a_second_region", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  fake.holdRuns = true;
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  const line = within(card).getByTestId("run-announce");
  await waitFor(() => expect(line).toHaveTextContent("Status: Queued"));
  const down = () => {
    throw new TypeError("Failed to fetch");
  };
  fake.on("GET", `/v1/runs/${runId}`, down, Infinity);
  fake.on("GET", `/v1/runs/${runId}/events`, down, Infinity);
  const shown = await within(card).findByTestId("run-reconnecting", {}, { timeout: 8000 });
  // The line drawn in the card is words to read; the card's one status says it.
  expect(shown).not.toHaveAttribute("role");
  await waitFor(() => expect(line).toHaveTextContent("Reconnecting"));
  expect(liveRegionsOf(card)).toEqual([line]);
});
