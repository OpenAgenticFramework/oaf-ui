// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_PULL_REQUEST, FAKE_RUN_ANSWER, FAKE_RUN_FAILURE_CODE, FAKE_TOOLS_ANSWER, FakeApi } from "../../api/fake";
import { e1Script, e1StepRows, plantE1Run } from "../../api/fake.workflowRuns";
import { buttonVariants } from "../../ds/components/button";
import { TechnicalLevelContext } from "../../ds/technicalLevel";
import { i18n } from "../../i18n";
import { markupOf, renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { heldRunLink, runOnDiagramPath } from "./PendingActionShared";
import { useReadable } from "./readable";
import { openSteps, openTimeline } from "./runPage.testing";

/** Continue grows with its label (min-height, not a fixed one: oaf-ui#420); the rest of its variant is the same. */
const growsWithItsLabel = (cls: string) => cls !== "h-control-md";

/** Fast enough for a test, and the same code path the screen runs at one second. */
const POLL = 5;

/**
 * Every state the run badge went through, newest last, as `<status>/<the words on the badge>`.
 *
 * Recorded as it happens rather than asserted at three moments. A `waitFor` that checks for one
 * status and then reads the next line is a race the test loses whenever the run moves on between the
 * two — and it loses it *silently*, by passing on the state that happened to be there. Watching the
 * document instead is what makes "in this order, without a reload" a claim rather than a hope.
 */
function watchStatus(): { seen: string[]; stop(): void } {
  const seen: string[] = [];
  const record = () => {
    const holder = document.querySelector("[data-run-status]");
    const badge = holder?.querySelector("[data-state]");
    if (!holder || !badge) return;
    const entry = `${holder.getAttribute("data-run-status")}/${badge.textContent}`;
    if (seen.at(-1) !== entry) seen.push(entry);
  };
  const observer = new MutationObserver(record);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  return { seen, stop: () => observer.disconnect() };
}

test("test_ask_agent_and_see_answer_live", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const watch = watchStatus();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const status = () => screen.getByTestId("run-status");
  // The run climbs to Done one poll per step, and that climb is the subject: a wait of its own, longer than
  // the one second the tests that only read a finished run need (they start from the run ended).
  await waitFor(() => expect(status()).toHaveTextContent("Done"), { timeout: 8000 });
  watch.stop();

  // The states arrived in the order a run passes through them, with no reload in between, each in
  // the run's own words (Queued, Working, Done): the sequence a person sees and the sequence the
  // service reported, together.
  // The answer arrives one read before the status does: in between the run is finishing, not
  // working (oaf-ui#144, A9).
  expect(watch.seen).toEqual(["queued/Queued", "running/Working", "running/Finishing", "succeeded/Done"]);

  // The Steps list tells it as a person would: preparing, then the answer.
  expect(screen.getAllByTestId("run-step").map((r) => `${r.getAttribute("data-kind")}/${r.getAttribute("data-state")}`)).toEqual(["preparing/done", "answered/done"]);
  // The full timeline, folded in Details, kept every event, oldest first, in plain words.
  const rows = within(await openTimeline()).getAllByRole("listitem");
  expect(rows.map((r) => r.textContent)).toEqual([
    expect.stringContaining("Queued"),
    expect.stringContaining("Starting"),
    expect.stringContaining("Running"),
    expect.stringContaining("Started working"),
    expect.stringContaining("An answer was produced"),
    expect.stringContaining("Finished working"),
    expect.stringContaining("Finished"),
  ]);
  // No word of the machinery anywhere on the page (BRIEF).
  expect(document.body.textContent).not.toMatch(/sealed box|engine/i);
  expect(within(screen.getByRole("region", { name: "Answer" })).getByText(FAKE_RUN_ANSWER)).toBeVisible();

  // It polled forward from the cursor it held rather than re-reading the whole stream, and it stopped
  // once the run had ended. (Which read carries which cursor is not asserted: `StrictMode` mounts the
  // effect twice, so the first cursor-less read happens more than once by design.)
  const reads = fake.requestsTo(`/v1/runs/${runId}/events`);
  expect(reads[0].query.get("after")).toBeNull();
  expect(reads.map((r) => r.query.get("after"))).toContain("1.1");
  const settled = reads.length;
  await new Promise((r) => setTimeout(r, POLL * 8));
  expect(fake.requestsTo(`/v1/runs/${runId}/events`).length).toBe(settled);
});

// The tests below are about what the page shows of an ended run. They start from the run ended, not from a
// queue it climbs one poll at a time: that climb is more than a wait's second on a loaded runner, and the
// live progression has its own tests (the first one in this file, the stream, Reconnecting, Cancel, Finishing).
test("test_run_failure_shows_reason", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ outcome: "failed" });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));
  // By its code, through the catalogue — never by parsing a message the service sent, and not
  // against a copy of the words either: a second copy of the sentence here is a copy that goes
  // stale, and the test that fails is then the one reporting a wording change as a screen defect.
  // What this asserts is that the reason reached the screen as its code and came back translated.
  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText(i18n.getFixedT("en")(`errors.${FAKE_RUN_FAILURE_CODE}`))).toBeVisible();
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
});

test("a failure reason with no translation says so in words, the run named in the technical layer (oaf-ui#140)", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed" });
  // The service may name a reason this build has never heard of; it must still be reportable.
  fake.runs.get(runId)!.script.at(-1)!.events.find((e) => e.type === "run.run.failed")!.payload.reason = "run.something_new";
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const alert = await screen.findByRole("alert");
  // The title says what went wrong in words; the reference (the run) is in the technical layer and the report.
  // DS-9: what is known, the run failed (at its step when the events name one), never "Something went wrong".
  expect(alert.querySelector("p.font-semibold")?.textContent).toMatch(/^This run failed( at step \S+)?\.$/);
  expect(within(alert).getByTestId("banner-technical")).toHaveTextContent(new RegExp(`reference\\s+${runId}`));
});

test("a failure with no words names the step it failed at, when the run says which (DS-9)", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed" });
  const failed = fake.runs.get(runId)!.script.at(-1)!.events.find((e) => e.type === "run.run.failed")!;
  failed.payload.reason = "run.something_new";
  failed.payload.failed_node = "fetch_prices";
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const alert = await screen.findByRole("alert");
  await waitFor(() => expect(alert.querySelector("p.font-semibold")?.textContent).toBe("This run failed at step fetch_prices."));
  expect(alert).not.toHaveTextContent("Something went wrong");
  // The title names the step, so the technical layer does not say it again; the code stays there for support.
  const technical = within(alert).getByTestId("banner-technical");
  await waitFor(() => expect(technical).toHaveTextContent(new RegExp(`reference\\s+${runId}`)));
  expect(within(technical).queryByTestId("run-failed-step")).toBeNull();
});

test("a run that ended on a refused site names the cause and the fix, not a fault to report (OpenAgenticFramework#180)", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed" });
  fake.runs.get(runId)!.script.at(-1)!.events.find((e) => e.type === "run.run.failed")!.payload.reason = "tool.host_not_allowed";
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const alert = await screen.findByRole("alert");
  const en = i18n.getFixedT("en");
  expect(alert.querySelector("p.font-semibold")?.textContent).toBe(en("errors.tool.host_not_allowed"));
  expect(alert).not.toHaveTextContent("Something went wrong");
  expect(alert).not.toHaveTextContent("tell whoever runs OAF");
  expect(within(alert).getByText(en("runs.failure.change_then_again"))).toBeVisible();
  expect(within(alert).getByTestId("banner-technical")).toHaveTextContent("tool.host_not_allowed");
});

test("a run whose agent never read the page it was given says so, and what to change, in both languages (oaf-engines#72)", async () => {
  const said = { en: /did not read the page.*tell it to read the address/, es: /no leyó la página.*dile que lea la dirección/ };
  for (const lang of ["en", "es"] as const) expect(i18n.getFixedT(lang)("errors.engine.page_not_read")).toMatch(said[lang]);

  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed" });
  fake.runs.get(runId)!.script.at(-1)!.events.find((e) => e.type === "run.run.failed")!.payload.reason = "engine.page_not_read";
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const alert = await screen.findByRole("alert");
  expect(alert.querySelector("p.font-semibold")?.textContent).toMatch(said.en);
  expect(alert).not.toHaveTextContent("Something went wrong");
  expect(alert).not.toHaveTextContent("tell whoever runs OAF");
  expect(within(alert).getByText(i18n.getFixedT("en")("runs.failure.change_then_again"))).toBeVisible();
  expect(within(alert).getByTestId("banner-technical")).toHaveTextContent("engine.page_not_read");
});

/**
 * The free `message` the reported event carried (oaf-ui#376): it names the fix, and it is still never
 * what the page shows — the code's catalogued words are. A test that asserted the sentence on screen
 * would pass just as well on a page that printed the service's text, which is the thing rule 10 forbids.
 */
const MAPPING_MESSAGE = "the mapping on its incoming connection has no task field. Map the message into `task`, for example `task = item.question`";

/** A workflow run whose `triage` step failed with `code`, the run ending with `reason`. */
function runFailedAtTriage(fake: FakeApi, workflowId: string, code: string, reason: string): string {
  return fake.plantWorkflowRun({
    workflowId,
    version: 1,
    advance: true,
    script: [
      {
        status: "running",
        events: [
          { type: "run.step.started", payload: { step_id: "s1", node_id: "intake", attempt: 1, input: [{ subject: "Refund now" }] } },
          { type: "run.step.succeeded", payload: { step_id: "s1", node_id: "intake", attempt: 1, output: [{ subject: "Refund now" }] } },
          { type: "run.step.started", payload: { step_id: "s2", node_id: "triage", attempt: 1, input: [{ subject: "Refund now" }] } },
          { type: "run.step.failed", payload: { step_id: "s2", node_id: "triage", attempt: 1, will_retry: false, error: { code, message: MAPPING_MESSAGE } } },
        ],
      },
      { status: "failed", events: [{ type: "run.run.failed", payload: { reason, failed_step: "s2", failed_node: "triage" } }] },
    ],
  });
}

test("a step whose agent was given no message says which field to map, in both languages (oaf-ui#376)", { timeout: 30_000 }, async () => {
  const said = { en: /no message to work on.*map a field named "task"/i, es: /ningún mensaje.*asigna un campo llamado "task"/i };
  for (const lang of ["en", "es"] as const) expect(i18n.getFixedT(lang)("errors.step.agent_message_missing")).toMatch(said[lang]);

  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const runId = runFailedAtTriage(fake, workflowId, "step.agent_message_missing", "step_failed");
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const banner = await screen.findByTestId("run-failure", {}, { timeout: 8000 });
  const en = i18n.getFixedT("en");
  // The step's error code leads the banner in its catalogued words, where "The run hit an error that has
  // no description here yet" used to stand: the fix is on the page, not only in the events.
  await waitFor(() => expect(within(banner).getByText(said.en)).toBeVisible(), { timeout: 8000 });
  expect(banner).not.toHaveTextContent(en("runs.failure.cause_unknown"));
  // A mistake in the workflow is not a fault to report: what to do is fix the step, not escalate it.
  expect(banner).not.toHaveTextContent("tell whoever runs OAF");
  expect(within(banner).getByTestId("run-failure-next")).toHaveTextContent(en("runs.failure.fix_then_again"));
  // Still by the code, never by the message the event carried beside it (rule 10).
  expect(banner).not.toHaveTextContent("item.question");
  expect(within(banner).getByTestId("banner-technical")).toHaveTextContent("step.agent_message_missing");

  // The page itself in Spanish, not only the catalogue. Every assertion above passes on a
  // page that renders English whatever the language is, which is what the title claims it
  // does not do.
  try {
    await i18n.changeLanguage("es");
    const es_banner = await screen.findByTestId("run-failure", {}, { timeout: 8000 });
    await waitFor(() => expect(within(es_banner).getByText(said.es)).toBeVisible(), { timeout: 8000 });
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the same failure carried as the run's own reason titles the banner with the fix (oaf-ui#376)", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  // The orchestrator can report the step's error code as the run's `status_reason`; then the code's words
  // are the banner's title, in place of "This run failed at step triage." with nothing that helps under it.
  const runId = runFailedAtTriage(fake, workflowId, "step.agent_message_missing", "step.agent_message_missing");
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const banner = await screen.findByTestId("run-failure", {}, { timeout: 8000 });
  const en = i18n.getFixedT("en");
  await waitFor(() => expect(banner.querySelector("p.font-semibold")?.textContent).toBe(en("errors.step.agent_message_missing")), { timeout: 8000 });
  expect(banner).not.toHaveTextContent("This run failed at step");
  expect(banner).not.toHaveTextContent("tell whoever runs OAF");
  expect(within(banner).getByText(en("runs.failure.fix_then_again"))).toBeVisible();
});

test("a run that is not there says it can't be found, and nothing keeps polling", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <RunPage runId="run_missing" pollMs={POLL} />);

  const page = await screen.findByTestId("definition-unavailable");
  expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("We can't find this run, or you can't open it");
  expect(screen.queryByRole("alert")).toBeNull();
  const settled = fake.requestsTo("/v1/runs/run_missing/events").length;
  await new Promise((r) => setTimeout(r, POLL * 8));
  expect(fake.requestsTo("/v1/runs/run_missing/events").length).toBe(settled);
});

test("a run this person may not open reads exactly as one that does not exist", async () => {
  const pages: string[] = [];
  const titles: string[] = [];
  for (const [status, code] of [
    [404, "run.not_found"],
    [403, "auth.forbidden"],
  ] as const) {
    const fake = new FakeApi();
    const refuse = () => new Response(JSON.stringify({ error: { code, message: "x", message_key: `errors.${code}`, details: {}, request_id: "req_1" } }), { status, headers: { "content-type": "application/json" } });
    fake.on("GET", "/v1/runs/run_x", refuse, Infinity);
    fake.on("GET", "/v1/runs/run_x/events", refuse, Infinity);
    const view = await renderSignedIn(fake, () => <RunPage runId="run_x" pollMs={POLL} />);
    const page = await screen.findByTestId("definition-unavailable");
    expect(within(page).getByRole("heading", { level: 1 })).toHaveTextContent("We can't find this run, or you can't open it");
    expect(screen.getByRole("link", { name: "All runs" })).toHaveAttribute("href", "/runs");
    expect(screen.queryByRole("alert")).toBeNull();
    pages.push(markupOf(view.container));
    titles.push(document.title);
    view.unmount();
  }
  expect(pages[1]).toBe(pages[0]);
  expect(titles[1]).toBe(titles[0]);
  expect(titles[0]).toBe("We can't find this run, or you can't open it - OpenAgenticFramework");
});

test("a page of events answered twice puts each event on the timeline once", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  // One batch is handed over a second time, as a retried request or a replayed response would be:
  // the same events, with the same ids. Without that, nothing in this suite distinguishes a
  // timeline that appends blindly from one that knows what it has already shown.
  let previous: string | null = null;
  let replayed = false;
  const inner = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      // The list (`listRunEvents`), not the stream: this run page falls back to it, as the stream is not served here.
      const isEvents = request.url.includes("/events") && !request.url.includes("/events/stream");
      if (isEvents && previous !== null && !replayed) {
        replayed = true;
        return new Response(previous, { status: 200, headers: { "content-type": "application/json" } });
      }
      const response = await inner(input, init);
      if (isEvents) previous = await response.clone().text();
      return response;
    },
  });

  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(replayed).toBe(true);

  // Seven events happened, so the timeline has seven rows however many times they were delivered.
  const rows = within(await openTimeline()).getAllByRole("listitem");
  expect(rows).toHaveLength(7);
});

test("test_a_failure_s_free_text_message_never_reaches_the_timeline", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed" });
  // A provider's reply can arrive in an engine's `message`, credential and all. The row shows the
  // event's **code** through the catalogue; the message is not ours to display (rule 10).
  const engineFailure = fake.runs.get(runId)!.script.at(-1)!.events.find((e) => e.type === "run.engine.failed")!;
  engineFailure.payload.message = "Authorization: Bearer sk-live-leaked-0987654321";
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));
  const timeline = await openTimeline();
  expect(within(timeline).getByText("Stopped working")).toBeVisible();
  // The code, read through the catalogue — and nowhere on the page the message it came with.
  expect(timeline.textContent).toContain("The provider could not be reached");
  expect(document.body.textContent).not.toContain("sk-live-leaked-0987654321");
});

test("an answer is shown as soon as the run produces it, before the run has ended", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  // The script stops at the event that carries the answer, so the run stays `running`: whatever this
  // test sees on screen, it saw before any terminal status existed to read.
  const script = fake.runs.get(runId)!.script;
  script.length = script.findIndex((step) => step.events.some((e) => e.type === "run.output.produced")) + 1;
  const { unmount } = await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  expect(await screen.findByText(FAKE_RUN_ANSWER)).toBeVisible();
  expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "running");
  unmount();
});

test("while the poll is retrying the page says it is reconnecting, and stops saying so after recovery", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  // Several in a row, backing off 5, 10, 20, 40 ms: long enough for the notice to be seen.
  for (let i = 0; i < 5; i++) fake.failNext("GET", `/v1/runs/${runId}/events`, 503, "platform.database_unreachable");
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  expect(await screen.findByTestId("run-reconnecting")).toHaveTextContent("Reconnecting...");
  await waitFor(() => expect(screen.queryByTestId("run-reconnecting")).toBeNull());
});

/** The `run.tool_call.completed` events of a planted tools run, to plant hostile values in. */
function toolEvents(fake: FakeApi, runId: string) {
  return fake.runs
    .get(runId)!
    .script.flatMap((step) => step.events)
    .filter((e) => e.type === "run.tool_call.completed");
}

test("test_run_shows_tool_rows_and_pr_link", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  const timeline = await openTimeline();
  const toolRows = within(timeline)
    .getAllByRole("listitem")
    .filter((row) => within(row).queryByTestId("tool-name"));
  // One row per call, in order: name, path for files.*, and the state as icon plus words.
  expect(
    toolRows.map((row) => ({
      tool: within(row).getByTestId("tool-name").textContent,
      path: within(row).queryByTestId("tool-path")?.textContent ?? null,
      state: row.querySelector("[data-state]")?.getAttribute("data-state"),
      label: row.querySelector("[data-state]")?.textContent,
    })),
  ).toEqual([
    { tool: "files.list", path: ".", state: "done", label: "Done" },
    { tool: "files.read", path: "../outside.txt", state: "failed", label: "Failed" },
    { tool: "files.write", path: "HELLO.md", state: "done", label: "Done" },
    { tool: "git.open_pull_request", path: null, state: "done", label: "Done" },
  ]);
  for (const row of toolRows) expect(row).toHaveTextContent("A tool ran");
  // The failed call is read by its code through the catalogue; the message the agent got is not shown.
  expect(toolRows[1]).toHaveTextContent("That path is outside the run's workspace.");
  expect(document.body.textContent).not.toContain("path escapes the checkout");

  // oaf-ui#52: the model call has words, and names the model the way the engine row does.
  const llmRows = within(timeline).getAllByText("The model answered");
  expect(llmRows).toHaveLength(3);
  expect(llmRows[0].parentElement).toHaveTextContent("model-1");
  expect(timeline.textContent).not.toContain("run.");
  expect(within(timeline).getByText("Outside content was read")).toBeVisible();

  // The Answer panel: the answer, and a link to the pull request that opens away from this page.
  const panel = screen.getByRole("region", { name: "Answer" });
  expect(within(panel).getByText(FAKE_TOOLS_ANSWER)).toBeVisible();
  const link = within(panel).getByRole("link", { name: `Pull request #${FAKE_PULL_REQUEST.number}` });
  expect(link).toHaveAttribute("href", FAKE_PULL_REQUEST.url);
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(panel).toHaveTextContent(`Branch ${FAKE_PULL_REQUEST.branch}`);
});

test("the pull request link and tool rows read in Spanish", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  await i18n.changeLanguage("es");
  try {
    fake.playRunToEnd(runId);
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));
    expect(screen.getByRole("link", { name: `Solicitud de cambios #${FAKE_PULL_REQUEST.number}` })).toBeVisible();
    expect(screen.getAllByText("El modelo respondió")).toHaveLength(3);
    expect(screen.getAllByText("Se usó una herramienta")).toHaveLength(4);
    // In the events, and in the chosen step's tool call too (oaf-ui#16).
    const refused = "Esa ruta está fuera del espacio de trabajo de la ejecución.";
    const timeline = await openTimeline();
    expect(within(timeline).getByText(refused)).toBeVisible();
    // The steps in Spanish: one per tool, named as code.
    const steps = await openSteps();
    const used = within(steps).getAllByRole("button").filter((b) => b.textContent?.startsWith("Usó"));
    expect(used.length).toBeGreaterThan(0);
    const said: boolean[] = [];
    for (const step of used) {
      fireEvent.click(step);
      await waitFor(() => expect(step).toHaveAttribute("aria-current", "true"));
      // The Step tab's own words (the Events tab is in the same panel).
      said.push(within(screen.getByTestId("run-panel-summary")).queryByText(refused) !== null);
    }
    expect(said).toContain(true);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("test_repository_text_is_rendered_as_text_never_html", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  // A path, a branch and an answer are all things a repository (or the agent reading one) chose.
  const markup = '<img src=x onerror="window.__pwned=1">';
  const [list] = toolEvents(fake, runId);
  (list.payload.input as Record<string, unknown>).path = markup;
  for (const step of fake.runs.get(runId)!.script) {
    for (const e of step.events) {
      if (e.type !== "run.output.produced") continue;
      e.payload.answer = `<b>bold</b>${markup}`;
      (e.payload.data as { pull_request: Record<string, unknown> }).pull_request.branch = markup;
    }
  }
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  expect(screen.getAllByTestId("tool-path")[0].textContent).toBe(markup);
  expect(screen.getByRole("region", { name: "Answer" })).toHaveTextContent(`Branch ${markup}`);
  expect(document.querySelector("img")).toBeNull();
  expect(document.querySelector("b")).toBeNull();
  expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
});

test("test_a_pull_request_url_that_is_not_http_is_never_a_link", async () => {
  for (const url of ["javascript:alert(document.domain)", "data:text/html,<script>alert(1)</script>", "/runs/run_1"]) {
    const fake = new FakeApi();
    const runId = fake.plantRun({ outcome: "tools" });
    for (const step of fake.runs.get(runId)!.script) {
      for (const e of step.events) {
        if (e.type === "run.output.produced") (e.payload.data as { pull_request: Record<string, unknown> }).pull_request.url = url;
      }
    }
    fake.playRunToEnd(runId);
    const { unmount } = await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
    // The answer still shows; the link does not, and no element anywhere carries the address.
    const panel = screen.getByRole("region", { name: "Answer" });
    expect(within(panel).getByText(FAKE_TOOLS_ANSWER)).toBeVisible();
    expect(within(panel).queryByRole("link")).toBeNull();
    expect(document.querySelector(`[href="${CSS.escape(url)}"]`), url).toBeNull();
    expect(document.body.innerHTML).not.toContain(url.slice(0, 12));
    unmount();
  }
});

test("a pull request with no answer text still gets its panel", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  for (const step of fake.runs.get(runId)!.script) {
    for (const e of step.events) if (e.type === "run.output.produced") delete e.payload.answer;
  }
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(within(screen.getByRole("region", { name: "Answer" })).getByRole("link")).toHaveAttribute("href", FAKE_PULL_REQUEST.url);
  expect(screen.queryByText("This run ended without an answer.")).toBeNull();
});

test("test_unknown_tool_error_reads_the_tool_failed_with_a_filtered_code", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  const refused = toolEvents(fake, runId).find((e) => e.payload.error)!;
  const code = `tool.brand_new <b>x</b> ${"z".repeat(80)}`;
  refused.payload.error = { code, message: "for the agent only" };
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  const row = screen.getByTestId("tool-error-code").closest("li")!;
  expect(row).toHaveTextContent("The tool failed");
  const shown = screen.getByTestId("tool-error-code").textContent!;
  expect(shown).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
  expect(shown.startsWith("tool.brand_newbxb")).toBe(true);
  expect(document.querySelector("li b")).toBeNull();
  expect(document.body.textContent).not.toContain("for the agent only");
});

test("an earlier output's pull request is not shown once a later output names none", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  const script = fake.runs.get(runId)!.script;
  // A second output, after the one with the pull request, that carries none.
  script.at(-1)!.events.unshift({ type: "run.output.produced", payload: { answer: "Never mind.", file_ids: [] } });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  const panel = screen.getByRole("region", { name: "Answer" });
  expect(within(panel).getByText("Never mind.")).toBeVisible();
  expect(within(panel).queryByRole("link")).toBeNull();
});

test("test_run_page_links_to_its_agent_by_name", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  // One link to the agent, in the header's meta line, by name.
  const link = await screen.findByTestId("run-agent-link");
  await waitFor(() => expect(link).toHaveTextContent("Support bot"));
  expect(link).toHaveAttribute("href", `/agents/${agent.id}`);
  expect(within(screen.getByTestId("run-meta")).getAllByRole("link")).toHaveLength(1);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  // "Continue in conversation" leads to the agent's chat, where the next question is asked.
  screen.getByRole("link", { name: "Continue in conversation" }).click();
  expect(window.location.pathname).toBe(`/agents/${agent.id}`);
  window.history.pushState(null, "", "/");
});

test("run_page_of_an_agent_the_person_cannot_read_neither_reads_nor_links_it", async () => {
  // oaf-ui#142 (A8): no `getAgent` that would be refused, and no link into a page that would refuse.
  const fake = new FakeApi();
  const runId = fake.plantRun({ agentId: "agt_somebody_elses" });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  await waitFor(() => expect(within(screen.getByTestId("run-meta")).getByText("Agent run")).toBeVisible());
  expect(screen.queryByTestId("run-agent-link")).toBeNull();
  expect(fake.requestsTo("/v1/agents/agt_somebody_elses", "GET")).toHaveLength(0);
});

/**
 * Shows what the page's own lists read (`useReadable`) as it is: the same query client as the run page, so
 * once it says "ready" or "unreadable" the page has the same answer. A test that asserts a link is *absent*
 * waits for this first, or it can pass before access is known.
 */
function ListsProbe() {
  const readable = useReadable();
  const state = readable === undefined ? "loading" : readable === null ? "unreadable" : "ready";
  return (
    <p data-testid="lists-probe" data-state={state}>
      {readable ? `${readable.agents.size} agents, ${readable.workflows.size} workflows` : ""}
    </p>
  );
}

test("an agent run links back to its agent and to its diagram, as a secondary action", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  const back = await screen.findByTestId("run-back-definition");
  expect(back).toHaveAttribute("href", `/agents/${agent.id}`);
  expect(back).toHaveTextContent("Support bot");
  // run-8: one Back arrow (on Runs), then a path; the link says what it is in the breadcrumb.
  expect(back).toHaveAccessibleName("Agent: Support bot");
  expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toContainElement(back);
  // The list stays one link away, and the meta line keeps its link.
  expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("href", "/runs");
  expect(screen.getByTestId("run-agent-link")).toHaveAttribute("href", `/agents/${agent.id}`);

  const show = screen.getByTestId("run-open-diagram");
  expect(show).toHaveAttribute("href", `/agents/${agent.id}?tab=runs&run=${runId}`);
  expect(show).toHaveAccessibleName("Show on the diagram");
  // A secondary by the classes its variant produces, and never the primary.
  expect(show).toHaveClass(...buttonVariants({ variant: "secondary" }).split(" "));
  expect(show).not.toHaveClass("bg-accent");
  expect(show.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  // The primary is still the run's own next step, and it stays last.
  expect(screen.getByTestId("run-continue")).toHaveClass(...buttonVariants({ variant: "primary" }).split(" ").filter(growsWithItsLabel));
  const actions = within(screen.getByTestId("run-actions")).getAllByRole("link");
  expect(actions.at(-1)).toBe(screen.getByTestId("run-continue"));
});

test("on a phone, Open on the canvas is in More (...) beside the primary; from 640 px it is its own button", async () => {
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const more = await screen.findByTestId("run-more");
  expect(more).toHaveAccessibleName("More actions: Open on the canvas");
  expect(more).toHaveClass("sm:hidden");
  expect(screen.getByTestId("run-open-diagram")).toHaveClass("max-sm:hidden");
  await userEvent.setup().click(more);
  await userEvent.setup().click(await screen.findByRole("menuitem", { name: "Open on the canvas" }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe(`/workflows/${workflowId}?tab=runs&run=${runId}`));
});

test("a workflow run links back to its workflow and opens on the canvas", async () => {
  const fake = new FakeApi();
  const { workflowId, runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const back = await screen.findByTestId("run-back-definition");
  expect(back).toHaveAttribute("href", `/workflows/${workflowId}`);
  await waitFor(() => expect(back).toHaveTextContent("Support intake"));
  const open = screen.getByTestId("run-open-diagram");
  expect(open).toHaveAttribute("href", `/workflows/${workflowId}?tab=runs&run=${runId}`);
  expect(open).toHaveAccessibleName("Open on the canvas");
  expect(open).toHaveClass(...buttonVariants({ variant: "secondary" }).split(" "));
  expect(open).not.toHaveClass("bg-accent");
  expect(screen.getByTestId("run-workflow-link")).toHaveAttribute("href", `/workflows/${workflowId}`);
});

test("a test run of a workflow links the same way", async () => {
  const fake = new FakeApi();
  const { workflowId } = plantE1Run(fake, { advance: true });
  const runId = fake.plantWorkflowRun({ workflowId, version: null, script: e1Script("pact_test"), steps: e1StepRows(), advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  expect(await screen.findByTestId("run-back-definition")).toHaveAttribute("href", `/workflows/${workflowId}`);
  expect(screen.getByTestId("run-open-diagram")).toHaveAttribute("href", `/workflows/${workflowId}?tab=runs&run=${runId}`);
});

test("the links to an agent or workflow the person may not open are not there, once access is known", async () => {
  const fake = new FakeApi();
  // The control: an agent the person may read, in the same setup, whose links do appear.
  const mine = fake.publishAgent({ name: "Support bot" });
  const controlRun = fake.plantRun({ agentId: mine.id });
  const agentRun = fake.plantRun({ agentId: "agt_somebody_elses" });
  const workflowRun = fake.plantWorkflowRun({ workflowId: "wf_somebody_elses", version: 1, script: e1Script("pact_x"), steps: e1StepRows(), advance: true });
  for (const runId of [agentRun, workflowRun]) {
    const { unmount } = await renderSignedIn(fake, () => (
      <>
        <ListsProbe />
        <RunPage runId={runId} pollMs={POLL} />
      </>
    ));
    // Access is known: both lists were asked and answered, and only the control agent is among them.
    await waitFor(() => expect(screen.getByTestId("lists-probe")).toHaveAttribute("data-state", "ready"));
    expect(screen.getByTestId("lists-probe")).toHaveTextContent("1 agents, 0 workflows");
    expect(fake.requestsTo("/v1/agents", "GET").length).toBeGreaterThan(0);
    expect(fake.requestsTo("/v1/workflows", "GET").length).toBeGreaterThan(0);
    await waitFor(() => expect(within(screen.getByTestId("run-meta")).getByText(/^(Agent|Workflow) run$/)).toBeVisible());
    expect(screen.queryByTestId("run-back-definition")).toBeNull();
    expect(screen.queryByTestId("run-open-diagram")).toBeNull();
    unmount();
  }
  await renderSignedIn(fake, () => (
    <>
      <ListsProbe />
      <RunPage runId={controlRun} pollMs={POLL} />
    </>
  ));
  await waitFor(() => expect(screen.getByTestId("lists-probe")).toHaveAttribute("data-state", "ready"));
  expect(await screen.findByTestId("run-back-definition")).toHaveAttribute("href", `/agents/${mine.id}`);
  expect(screen.getByTestId("run-open-diagram")).toBeVisible();
});

test("when the lists cannot be read the new links wait for a known yes; the meta line's link stays as it was", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  fake.failNext("GET", "/v1/agents", 500, "platform.unavailable");
  await renderSignedIn(fake, () => (
    <>
      <ListsProbe />
      <RunPage runId={runId} pollMs={POLL} />
    </>
  ));
  await waitFor(() => expect(screen.getByTestId("lists-probe")).toHaveAttribute("data-state", "unreadable"));
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(screen.queryByTestId("run-back-definition")).toBeNull();
  expect(screen.queryByTestId("run-open-diagram")).toBeNull();
  // Unchanged: nothing is hidden on a guess, so the meta line still links the agent.
  expect(screen.getByTestId("run-agent-link")).toHaveAttribute("href", `/agents/${agent.id}`);
});

test("only an agent or a workflow run has a way back to what ran or onto its diagram", () => {
  const run = (kind: string) => ({ id: "run_1", definition: { kind, id: "def 1", version: 1 } }) as never;
  expect(runOnDiagramPath(run("agent"))).toBe("/agents/def%201?tab=runs&run=run_1");
  expect(runOnDiagramPath(run("workflow"))).toBe("/workflows/def%201?tab=runs&run=run_1");
  for (const kind of ["assistant", "quick_agent", "diagnostic", "system", "something_new"]) {
    expect(runOnDiagramPath(run(kind))).toBeNull();
    // Needs you falls back to the run's own page.
    expect(heldRunLink(run(kind), "run_1", true)).toEqual({ href: "/runs/run_1", canvas: false });
  }
});

for (const kind of ["assistant", "quick_agent"] as const) {
  test(`a run of kind ${kind} shows no way back to a definition and no diagram action`, async () => {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Support bot" });
    const runId = fake.plantRun({ agentId: agent.id });
    fake.runs.get(runId)!.run.definition = { kind, id: agent.id, version: 1 };
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
    expect(screen.queryByTestId("run-back-definition")).toBeNull();
    expect(screen.queryByTestId("run-open-diagram")).toBeNull();
    expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("href", "/runs");
  });
}

test("a run with nothing to offer leaves its actions container empty, and hidden by its own class", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ diagnostic: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(screen.queryByTestId("run-back-definition")).toBeNull();
  const actions = screen.getByTestId("run-actions");
  expect(actions).toBeEmptyDOMElement();
  expect(actions).toHaveClass("empty:hidden");
});

test("a run in progress offers the diagram link beside Cancel", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id, outcome: "waits" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  expect(await screen.findByTestId("run-open-diagram")).toHaveAttribute("href", `/agents/${agent.id}?tab=runs&run=${runId}`);
  expect(screen.getByTestId("run-cancel")).toBeVisible();
});

test("the links read in Spanish", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    expect(await screen.findByRole("link", { name: "Abrir en el lienzo" })).toHaveAttribute("data-testid", "run-open-diagram");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the agent's link reads in Spanish: Mostrar en el diagrama", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    expect(await screen.findByRole("link", { name: "Mostrar en el diagrama" })).toHaveAttribute("href", `/agents/${agent.id}?tab=runs&run=${runId}`);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("test_ask_another_question_carries_the_runs_thread", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const thread = fake.plantThread(agent.id, "k1");
  const runId = fake.plantRun({ agentId: agent.id, threadId: thread.id });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  screen.getByRole("link", { name: "Continue in conversation" }).click();
  expect(window.location.pathname).toBe(`/agents/${agent.id}`);
  expect(new URLSearchParams(window.location.search).get("thread")).toBe(thread.id);
  window.history.pushState(null, "", "/");
});

test.each([
  ["en", "Full timeline", "Asked for an approval"],
  ["es", "Línea de tiempo completa", "Pidió una aprobación"],
] as const)("a waiting run's timeline names the approval it asked for, never the raw event type (%s)", async (lang, _timelineName, words) => {
  const fake = new FakeApi();
  const { runId } = fake.plantWaitingRun();
  await i18n.changeLanguage(lang);
  try {
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    const timeline = await openTimeline();
    // The event, and the trace step it belongs to, say it both.
    await waitFor(() => expect(within(timeline).getAllByText(words)[0]).toBeVisible());
    expect(timeline).not.toHaveTextContent("run.pending_action.created");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a diagnostic run offers no 'Continue in conversation' nor 'Try again': it asked nothing", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ diagnostic: true });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));
  expect(screen.queryByRole("link", { name: "Continue in conversation" })).toBeNull();
  expect(screen.queryByTestId("run-try-again")).toBeNull();
});

test("the_run_page_follows_a_run_over_the_event_stream_with_the_same_timeline", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), { timeout: 8000 });
  const rows = within(await openTimeline()).getAllByRole("listitem");
  // The same seven events the poll shows, each once.
  expect(rows).toHaveLength(7);
  expect(screen.getByText(FAKE_RUN_ANSWER)).toBeVisible();
  expect(fake.requestsTo(`/v1/runs/${runId}/events/stream`).length).toBeGreaterThanOrEqual(1);
  // The list was read only to make sure the timeline was whole at the end (StrictMode mounts twice).
  expect(fake.requestsTo(`/v1/runs/${runId}/events`).length).toBeLessThanOrEqual(4);
});

// oaf-ui#116: what ran and what came out first, the rest folded.

test("the header says what ran: its name as the heading, its input in the Input row under it, the status beside it, one meta line", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  // The name the runs list shows for the row (decision of 2026-12-23, runs step 1), the input's words under it, in
  // the header's Input row (runs step 2b).
  const heading = screen.getByRole("heading", { level: 1 });
  await waitFor(() => expect(heading).toHaveTextContent("Run: Support bot"));
  expect(document.title).toBe("Run: Support bot - OpenAgenticFramework");
  const excerpt = await screen.findByTestId("run-io-input-value");
  expect(excerpt).toHaveTextContent(/^A question$/);
  expect(heading).not.toHaveTextContent("A question");
  // Under the heading, before the meta line.
  expect(heading.compareDocumentPosition(excerpt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(excerpt.compareDocumentPosition(screen.getByTestId("run-meta")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Never the id as the headline: it is in Details, the reference to quote.
  expect(heading).not.toHaveTextContent(runId);
  const meta = screen.getByTestId("run-meta");
  await waitFor(() => expect(meta).toHaveTextContent("Support bot"));
  expect(within(meta).getByTestId("run-version")).toHaveTextContent("Published v1");
  await waitFor(() => expect(within(meta).getByTestId("run-starter")).toHaveTextContent("Ana Pérez"));
  expect(meta.querySelector("time")).not.toBeNull();
  expect(within(meta).getByTestId("run-took")).toBeInTheDocument();
});

test("a workflow run is headed by the workflow's name, in Spanish too", async () => {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, { advance: true });
  await i18n.changeLanguage("es");
  try {
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ejecución: Support intake"));
    expect(document.title).toBe("Ejecución: Support intake - OpenAgenticFramework");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("every state of the run page has the runs pages' one width: its code loading, the run being read, an agent run, a workflow run", async () => {
  const width = () => document.querySelector("#main [data-page], [data-page]")?.getAttribute("data-width");
  const fake = new FakeApi();
  const agentRun = fake.plantRun();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on(
    "GET",
    `/v1/runs/${agentRun}`,
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  const view = await renderSignedIn(fake, () => <RunPage runId={agentRun} pollMs={POLL} />);
  // The first frame is the lazy page's fallback, then the page itself while the run is read.
  expect(width()).toBe("wide");
  await screen.findByTestId("run-loading", {}, { timeout: 5000 });
  expect(width()).toBe("wide");
  release();
  await waitFor(() => expect(screen.getByTestId("run-status")).toBeInTheDocument());
  expect(width()).toBe("wide");
  view.unmount();

  const { runId } = plantE1Run(fake, { advance: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await screen.findByTestId("workflow-run");
  expect(width()).toBe("wide");
});

test("the answer comes first, as markdown, and Copy puts its text on the clipboard", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  const source = "# Today\n\nThree **stories**, from [the wire](https://news.example.test).\n\n- one\n- two";
  for (const step of fake.runs.get(runId)!.script) for (const e of step.events) if (e.type === "run.output.produced") e.payload.answer = source;
  // user-event brings its own clipboard; this one, set after it, records what was written.
  const user = userEvent.setup();
  const written: string[] = [];
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => void written.push(text) } });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));

  const answer = screen.getByRole("region", { name: "Answer" });
  // Its headings sit under the page's own: h3, never a second h1.
  expect(within(answer).getByRole("heading", { level: 3, name: "Today" })).toBeVisible();
  expect(within(answer).getByText("stories").tagName).toBe("STRONG");
  const link = within(answer).getByRole("link", { name: "the wire" });
  expect(link).toHaveAttribute("href", "https://news.example.test/");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(within(answer).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["one", "two"]);
  // The answer is before the steps and the details in reading order.
  const steps = screen.getByTestId("run-steps");
  expect(answer.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await user.click(within(answer).getByRole("button", { name: "Copy the answer" }));
  expect(written).toEqual([source]);
  expect(await within(answer).findByText("Copied")).toBeVisible();
});

test("the run summary and the events show for every reader, folded for none (runs step 2)", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  fake.playRunToEnd(runId);
  for (const level of ["non-technical", "technical"] as const) {
    const shown = await renderSignedIn(fake, () => (
      <TechnicalLevelContext.Provider value={level}>
        <RunPage runId={runId} pollMs={POLL} />
      </TechnicalLevelContext.Provider>
    ));
    await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
    expect(screen.getByTestId("run-summary")).toBeVisible();
    expect(screen.queryByTestId("run-details")).toBeNull();
    // No bottom panel to fold (C4b): Events is a tab of the right panel.
    expect(screen.queryByTestId("run-dock")).toBeNull();
    expect(await openTimeline()).toBeVisible();
    shown.unmount();
  }
});

test("a done run: Continue in conversation is the primary, Try again beside it", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  const actions = screen.getByTestId("run-actions");
  const names = within(actions).getAllByRole("link").concat(within(actions).getAllByRole("button")).map((el) => el.textContent);
  expect(names.sort()).toEqual(["Continue in conversation", "Try again"]);
  expect(screen.getByTestId("run-continue")).toHaveClass(...buttonVariants({ variant: "primary" }).split(" ").filter(growsWithItsLabel));
  expect(screen.getByTestId("run-try-again")).toHaveClass(...buttonVariants({ variant: "secondary" }).split(" "));
  expect(screen.queryByTestId("run-cancel")).toBeNull();
});

test("a failed run: Try again with the same input is the primary, starts the same run again and opens it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id, outcome: "failed" });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));

  const again = screen.getByRole("button", { name: "Try again with the same input" });
  expect(again).toHaveClass(...buttonVariants({ variant: "primary" }).split(" "));
  expect(screen.getByTestId("run-continue")).toHaveClass(...buttonVariants({ variant: "secondary" }).split(" ").filter(growsWithItsLabel));
  // The step it stopped at says so; why is the alert's to say, once.
  expect(screen.getAllByTestId("run-step").at(-1)).toHaveAttribute("data-state", "failed");
  expect(screen.getAllByTestId("run-step").at(-1)).toHaveTextContent("stopped here");

  await userEvent.setup().click(again);
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/runs\/run_/));
  const started = fake.requestsTo("/v1/runs", "POST");
  expect(started).toHaveLength(1);
  expect(started[0].body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "A question" }, test: false });
  expect(started[0].headers.get("idempotency-key")).toBeTruthy();
  expect(window.location.pathname).not.toBe(`/runs/${runId}`);
  window.history.pushState(null, "", "/");
});

test("a run whose input was not kept offers no Try again: there is no same input to send", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "failed", summaryOnly: true });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));
  expect(screen.queryByTestId("run-try-again")).toBeNull();
  // With no input to quote, the heading is still what ran, and nothing stands under it.
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Run: Agent run$/));
  expect(screen.queryByTestId("run-excerpt")).toBeNull();
});

test("while it runs, the only action is Cancel, and the step it is on is current", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  expect(await screen.findByTestId("run-cancel")).toBeVisible();
  expect(screen.queryByTestId("run-try-again")).toBeNull();
  expect(screen.queryByTestId("run-continue")).toBeNull();
  await waitFor(() => expect(screen.getAllByTestId("run-step").at(-1)).toHaveAttribute("data-state", "current"));
});

test("an answer in before the run's status caught up reads Finishing, not Working (oaf-ui#144, A9)", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  // The status is still `running`, the answer is already in (about 0.8 s in the second login pass).
  const runId = fake.plantTraceRun({ status: "running", steps: [{ type: "run.output.produced", payload: { answer: "The pool reopens on Saturday." } }] });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await screen.findByText("The pool reopens on Saturday.");
  const status = screen.getByTestId("run-status");
  expect(status).toHaveAttribute("data-run-status", "running");
  expect(status).toHaveTextContent("Finishing");
  expect(status).not.toHaveTextContent("Working");
  expect(status.querySelector("[data-answered]")).not.toBeNull();
  expect(screen.getAllByTestId("run-step").at(-1)).toHaveAttribute("data-kind", "answered");
  // The badge says Finishing, so the run is no longer offered for cancelling (oaf-ui#144, A9).
  expect(screen.queryByTestId("run-cancel")).toBeNull();
});

test("a cancel confirmation already open stays open when the answer lands, and says the run has ended (oaf-ui#144, A9)", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId("run-cancel"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByTestId("run-cancel-description")).toHaveTextContent("The run stops and what it set up is removed.");

  // The answer comes in while the run is still `running`: the next read plays the step the test puts after the one it is on.
  const state = fake.runs.get(runId)!;
  state.script = [...state.script.slice(0, state.position), { status: "running", events: [{ type: "run.output.produced", payload: { answer: "The pool reopens on Saturday." } }] }];
  fake.holdRuns = false;
  await waitFor(() => expect(screen.getByTestId("run-status").querySelector("[data-answered]")).not.toBeNull());

  // The same dialog, not a new one: it did not vanish under the cursor. It no longer offers to cancel.
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(within(dialog).getByTestId("run-cancel-description")).toHaveTextContent("This run has already ended");
  expect(within(dialog).queryByRole("button", { name: "Cancel run" })).toBeNull();
  expect(screen.queryByTestId("run-cancel")).toBeNull();
  await user.click(within(dialog).getByRole("button", { name: "Got it" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByTestId("run-cancel")).toBeNull();
});

// ---- feedback states (approved 2026-12-20) -----------------------------------------------------------

test("a timed-out run is a warning that names its limit, and plain Try again is its main action", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id, outcome: "timed_out" });
  fake.playRunToEnd(runId);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "timed_out"));
  const warning = screen.getByTestId("run-timed-out");
  expect(warning).toHaveAttribute("data-tone", "warning");
  expect(warning).toHaveTextContent("This run was stopped by a limit: longest run time.");
  // Not a failure: no danger banner, no Explain.
  expect(screen.queryByTestId("run-failure")).toBeNull();
  const again = screen.getByTestId("run-try-again");
  expect(again).toHaveAccessibleName("Try again");
  expect(again).toHaveClass(...buttonVariants({ variant: "primary" }).split(" "));
});

test("Try again is busy while the new run starts: Starting, and one press starts one run", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot" });
  const runId = fake.plantRun({ agentId: agent.id, outcome: "failed" });
  fake.playRunToEnd(runId);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const again = await screen.findByTestId("run-try-again");
  const user = userEvent.setup();
  await user.click(again);
  await waitFor(() => expect(again).toHaveAttribute("aria-busy", "true"));
  expect(again).toHaveTextContent("Starting");
  await user.click(again);
  release();
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/runs\/run_/));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
  window.history.pushState(null, "", "/");
});

test("while the run is read the page says Loading the run, after a moment, with placeholders", async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  // Every read of the run, not only the first: StrictMode mounts the page twice.
  fake.on(
    "GET",
    `/v1/runs/${runId}`,
    async (req) => {
      await held;
      return fake.answerUnheld(req);
    },
    100,
  );
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const loading = await screen.findByTestId("run-loading", {}, { timeout: 5000 });
  // Its placeholders are busy; its status is not inside them, so it is spoken.
  await waitFor(() => expect(loading.querySelector("[aria-busy=true] [data-skeleton]")).not.toBeNull());
  // The heading's words are there for a screen reader from the start; the label comes after 300 ms.
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Loading the run");
  await waitFor(() => expect(within(loading).getByRole("status")).toHaveTextContent("Loading the run"));
  expect(within(loading).getByRole("status").closest("[aria-busy]")).toBeNull();
  expect(loading.querySelector("[data-skeleton]")).not.toBeNull();
  release();
  await waitFor(() => expect(screen.queryByTestId("run-loading")).toBeNull());
});
