// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { RunEvent } from "../../api/runs";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { attemptOf, formatDuration } from "./RunDetails";
import RunPage from "./RunPage";
import { openRunDetails, openTimeline } from "./runPage.testing";

const POLL = 5;

function starting(seq: number, attempt: unknown): RunEvent {
  return {
    id: `evt_${seq}`,
    run_id: "run_1",
    seq,
    epoch: 1,
    type: "run.run.starting",
    time: "2026-11-17T10:00:00Z",
    actor: { kind: "system", id: "m09" },
    tenant_id: null,
    scope: "tenant",
    payload: { attempt, fencing: seq },
    schema_version: 1,
  };
}

test("the attempt is the latest run.run.starting's, and nothing before one has been seen", () => {
  expect(attemptOf([])).toBeNull();
  expect(attemptOf([starting(1, 1), starting(5, 2)])).toBe(2);
  // A malformed attempt is not shown as a number it is not.
  expect(attemptOf([starting(1, "2")])).toBeNull();
  expect(attemptOf([starting(1, 0)])).toBeNull();
});

test("a duration is said in the unit a person would use, in the page's language", () => {
  expect(formatDuration(42_000, "en")).toBe("42 seconds");
  expect(formatDuration(90_000, "en")).toBe("1.5 minutes");
  expect(formatDuration(2 * 3600_000, "en")).toBe("2 hours");
  expect(formatDuration(42_000, "es")).toBe("42 segundos");
  // A clock that put the end before the start does not produce a negative duration.
  expect(formatDuration(-5, "en")).toBe("0 seconds");
});

test("test_run_view_shows_definition_trigger_attempt_and_timing", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  // Names, not ids (OpenAgenticFramework#643): the agent, linked to its page, and who started it, in the header's
  // meta line, their one place (runs step 2).
  const meta = screen.getByTestId("run-meta");
  await waitFor(() => expect(within(meta).getByTestId("run-agent-link")).toHaveTextContent("Trial agent"));
  expect(within(meta).getByTestId("run-agent-link")).toHaveAttribute("href", "/agents/agt_1");
  expect(within(meta).getByTestId("run-version")).toHaveTextContent("Published v1");
  await waitFor(() => expect(within(meta).getByTestId("run-starter")).toHaveTextContent("Ana Pérez"));
  expect(within(meta).getByTestId("run-took")).toBeVisible();
  // The run summary keeps what the header does not say: a first attempt is every run's, so it is not said
  // (oaf-ui#116); the id, the reference to quote, is; and the exact start and end.
  const details = within(await openRunDetails()).getByRole("region", { name: "About this run" });
  expect(within(details).queryByTestId("run-attempt")).toBeNull();
  expect(within(details).getByTestId("run-id")).toHaveTextContent(runId);
  expect(within(details).getByTestId("run-started").querySelector("time")).not.toBeNull();
  expect(within(details).getByTestId("run-ended").querySelector("time")).not.toBeNull();
  // Nothing of the header's is repeated there.
  expect(within(details).queryByTestId("run-definition")).toBeNull();
  expect(within(details).queryByTestId("run-trigger")).toBeNull();
  expect(within(details).queryByTestId("run-duration")).toBeNull();
  // A run that kept its data says nothing about not keeping it.
  expect(screen.queryByTestId("run-data-not-kept")).toBeNull();
});

test("a run a trigger fired names the trigger, as text", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ trigger: { kind: "schedule", id: "<b>trg_1</b>", firing_key: "2026-11-17T10:00" } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const trigger = await screen.findByTestId("run-starter");
  expect(trigger).toHaveTextContent("Schedule trigger <b>trg_1</b>");
  expect(trigger.querySelector("b")).toBeNull();
});

test("a run started through a trigger reference names the trigger's kind, not its id (oaf-ui#225)", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  fake.triggers.push({
    id: "trg_01a2b",
    kind: "schedule",
    target: { kind: "agent", id: "agt_1" },
    enabled: true,
    limits: { max_running: 10, max_starts_per_minute: 60 },
    spec_view: {},
    url: null,
    address: null,
    created_at: "2026-12-20T10:00:00Z",
  } as unknown as (typeof fake.triggers)[number]);
  const runId = fake.plantRun({ trigger: { kind: "trigger", id: "trg_01a2b" } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const trigger = await screen.findByTestId("run-starter");
  await waitFor(() => expect(trigger).toHaveTextContent("Schedule trigger"));
  expect(trigger).not.toHaveTextContent("trg_01a2b");
});

test("a trigger reference the person may not read still says a trigger started it, with no id", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ trigger: { kind: "trigger", id: "trg_gone" } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const trigger = await screen.findByTestId("run-starter");
  await waitFor(() => expect(trigger).toHaveTextContent("A trigger"));
  expect(trigger).not.toHaveTextContent("trg_gone");
});

// Written out rather than read from the catalogue: a test that read it would pass with any label,
// including the raw kind the row used to show.
const TRIGGER_KIND_TEXT = [
  ["en", "webhook", "Webhook trigger trg_1"],
  ["en", "schedule", "Schedule trigger trg_1"],
  ["en", "watcher", "Watcher trigger trg_1"],
  ["en", "email", "Email trigger trg_1"],
  ["es", "webhook", "Disparador de webhook trg_1"],
  ["es", "schedule", "Disparador de programación trg_1"],
  ["es", "watcher", "Disparador de observador trg_1"],
  ["es", "email", "Disparador de correo electrónico trg_1"],
] as const;

test.each(TRIGGER_KIND_TEXT)("in %s, a %s trigger is named by its label", async (language, kind, expected) => {
  await i18n.changeLanguage(language);
  try {
    const fake = new FakeApi();
    fake.publishAgent({ name: "Trial agent" });
    const runId = fake.plantRun({ trigger: { kind, id: "trg_1" } });
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    expect(await screen.findByTestId("run-starter")).toHaveTextContent(expected, { normalizeWhitespace: true });
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("every trigger kind has a label in both languages, and the cases above cover each", () => {
  for (const language of ["en", "es"]) {
    const kinds = Object.keys(i18n.getResource(language, "translation", "runs.details.trigger_kind") as Record<string, string>);
    expect(kinds.sort()).toEqual(["email", "schedule", "watcher", "webhook"]);
    expect(TRIGGER_KIND_TEXT.filter(([l]) => l === language).map(([, k]) => k).sort()).toEqual(kinds);
  }
});

test("a trigger kind this build does not know is shown as sent, as text", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ trigger: { kind: "<i>pager</i>", id: "trg_1" } });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const trigger = await screen.findByTestId("run-starter");
  expect(trigger).toHaveTextContent("<i>pager</i> trigger trg_1");
  expect(trigger.querySelector("i")).toBeNull();
});

test("summary_only_run_says_data_not_kept", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ summaryOnly: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"));
  expect(screen.getByTestId("run-data-not-kept")).toHaveTextContent("its input, output and error details were not stored");
  // And it does not claim an answer it never kept.
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
});

test("summary-only and the details read in Spanish", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = new FakeApi();
    fake.publishAgent({ name: "Trial agent" });
    const runId = fake.plantRun({ summaryOnly: true });
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-ended").querySelector("time")).not.toBeNull());
    await openRunDetails();
    expect(screen.getByRole("region", { name: "Sobre esta ejecución" })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("run-agent-link")).toHaveTextContent("Trial agent"));
    expect(screen.getByTestId("run-version")).toHaveTextContent(/v1/);
    expect(screen.getByTestId("run-data-not-kept")).toHaveTextContent("no se guardaron");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("test_cancel_a_run_that_has_not_ended", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  // The run stays in flight however often it is read, so only the cancel can end it.
  fake.holdRuns = true;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await user.click(await screen.findByTestId("run-cancel"));
  const dialog = await screen.findByRole("dialog", { name: "Cancel this run?" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));

  // The page shows what the service now says: the badge, and the event on the timeline.
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "cancelled"));
  const timeline = await openTimeline();
  // The event, and the trace step it belongs to, named "Cancelled" both.
  await waitFor(() => expect(within(timeline).getAllByText("Cancelled")[0]).toBeVisible());
  // And the Steps list ends on it.
  expect(screen.getAllByTestId("run-step").at(-1)).toHaveAttribute("data-kind", "cancelled");
  // A cancel is what the person asked for: the step is Stopped, never the red Failed (oaf-ui#168).
  const last = screen.getAllByTestId("run-step").at(-1)!.closest("li")!;
  expect(last).toHaveAttribute("data-state", "stopped");
  expect(last).toHaveTextContent("Stopped: Cancelled");
  expect(last).not.toHaveTextContent("Failed");
  // Chosen, the step's head badge says Cancelled in the skipped look, not the failure's words.
  await user.click(within(last).getByRole("button", { name: "Cancelled" }));
  const back = await screen.findByTestId("step-back");
  const head = back.closest("div.grid")!;
  expect(head).toHaveTextContent("Cancelled");
  expect(head).not.toHaveTextContent("Failed");
  expect(screen.queryByRole("dialog")).toBeNull();
  // Ended, so there is nothing left to cancel, and the cancel was sent exactly once.
  expect(screen.queryByTestId("run-cancel")).toBeNull();
  expect(fake.requestsTo(`/v1/runs/${runId}/cancel`).filter((r) => r.method === "POST")).toHaveLength(1);
});

test("keeping the run sends nothing", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await user.click(await screen.findByTestId("run-cancel"));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Keep running" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/runs/${runId}/cancel`)).toHaveLength(0);
  expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "queued");
});

test("a refused cancel is shown by its key, inside the dialog", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  fake.failNext("POST", `/v1/runs/${runId}/cancel`, 409, "run.not_cancellable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await user.click(await screen.findByTestId("run-cancel"));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));
  expect(await within(dialog).findByText("This run can no longer be cancelled.")).toBeVisible();
});

test("a cancel refused because the run finished meanwhile stays on screen", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await user.click(await screen.findByTestId("run-cancel"));
  const dialog = await screen.findByRole("dialog");
  // The run finishes between the click and the answer, and the cancel is refused.
  fake.on("POST", `/v1/runs/${runId}/cancel`, () => {
    fake.holdRuns = false;
    fake.runs.get(runId)!.position = fake.runs.get(runId)!.script.length;
    return new Response(JSON.stringify({ error: { code: "run.not_cancellable", message: "x", message_key: "errors.run.not_cancellable", details: {}, request_id: "req_1" } }), {
      status: 409,
      headers: { "content-type": "application/json" },
    });
  });
  await user.click(within(dialog).getByRole("button", { name: "Cancel run" }));

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));
  // The poll has seen the end, and the refusal and the reason are both still there to read.
  const still = screen.getByRole("dialog");
  expect(await within(still).findByText("This run can no longer be cancelled.")).toBeVisible();
  expect(within(still).getByTestId("run-cancel-description")).toHaveTextContent("This run has already ended");
  expect(within(still).queryByRole("button", { name: "Cancel run" })).toBeNull();
  expect(screen.queryByTestId("run-cancel")).toBeNull();
  await user.click(within(still).getByRole("button", { name: "Got it" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("past_run_opens_read_only", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ outcome: "failed" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));
  expect(screen.queryByTestId("run-cancel")).toBeNull();
  // The same view, read-only: the details (the Summary tab) and the events (their tab) are still there.
  expect(screen.getByRole("region", { name: "About this run" })).toBeVisible();
  const timeline = await openTimeline();
  expect(timeline).toBeVisible();
});

test.each([
  ["en", "Diagnostic"],
  ["es", "Diagnóstico"],
] as const)("a built-in diagnostic is named by its kind alone, never its raw id (%s)", async (lang, label) => {
  await i18n.changeLanguage(lang);
  try {
    const fake = new FakeApi();
    const runId = fake.plantRun({ diagnostic: true });
    await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
    await waitFor(() => expect(screen.getByTestId("run-ended").querySelector("time")).not.toBeNull());
    // Exactly the label, as the heading names it: "Diagnóstico diagnostic, versión 1" is what this replaced.
    const prefix = lang === "en" ? "Run: " : "Ejecución: ";
    expect(screen.getByTestId("run-heading").textContent).toBe(`${prefix}${label}`);
    expect(screen.getByTestId("run-meta")).not.toHaveTextContent("diagnostic");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("while the cancel is sent, its button is busy and Keep running says why it waits", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  let answer: (r: Response) => void = () => {};
  fake.on("POST", `/v1/runs/${runId}/cancel`, () => new Promise<Response>((resolve) => (answer = resolve)));
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await user.click(await screen.findByTestId("run-cancel"));
  const dialog = await screen.findByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Cancel run" });
  await user.click(confirm);
  await waitFor(() => expect(confirm).toHaveAttribute("aria-busy", "true"));
  expect(confirm).toHaveTextContent("Cancelling");
  const keep = within(dialog).getByRole("button", { name: "Keep running" });
  expect(keep).toHaveAttribute("aria-disabled", "true");
  expect(keep).toHaveAccessibleDescription("Wait until the current action finishes.");
  // A second press while it is busy sends nothing more.
  await user.click(confirm);
  expect(fake.requestsTo(`/v1/runs/${runId}/cancel`).filter((r) => r.method === "POST")).toHaveLength(1);
  answer(new Response(JSON.stringify({ error: { code: "run.not_cancellable", message: "x", message_key: "errors.run.not_cancellable", details: {}, request_id: "req_1" } }), { status: 409, headers: { "content-type": "application/json" } }));
  await waitFor(() => expect(confirm).not.toHaveAttribute("aria-busy"));
});
