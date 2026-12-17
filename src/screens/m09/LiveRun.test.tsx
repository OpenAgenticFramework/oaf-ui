// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Run feedback (proposal v1 sections 2, 4.2 and 4.3): the starting card and its slow-start line, the
 * run's own status words in both languages, the activity line, and the live card's announcements.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_RUN_ANSWER, FakeApi } from "../../api/fake";
import { RUN_STATUSES, type Run, type RunEvent, type RunStatus } from "../../api/runs";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import { renderScreen, renderSignedIn } from "../harness";
import { LiveRunCard, RunActivity, RunStarting, waitingSinceOf } from "./LiveRun";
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
  expect(card).toHaveTextContent("Starting…");
  expect(card).toHaveAttribute("aria-busy", "true");
  expect(within(card).getByTestId("run-announce")).toBeEmptyDOMElement();
  pass(50);
  expect(within(card).getByTestId("run-announce")).toHaveTextContent("Run started");
  pass(99);
  expect(screen.queryByTestId("run-slow-start")).toBeNull();
  pass(1);
  expect(screen.getByTestId("run-slow-start")).toHaveTextContent("Starting is taking longer than usual.");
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
  expect(screen.getByTestId("thinking")).toHaveTextContent("Thinking…");
  expect(screen.getByTestId("tool")).toHaveTextContent("Using web_search…");
  expect(screen.getByTestId("closed")).toHaveTextContent("Working on it…");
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
  expect(card).toHaveAttribute("aria-busy", "false");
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
