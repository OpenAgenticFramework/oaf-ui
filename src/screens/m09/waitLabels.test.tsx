// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Runs step 2i: a `run.run.waiting` row says what the run waits for, from its payload's `wait_kind` (M09 `waits`:
 * `pending_action`, `timer`, `child`, `event`, `input`). Only a wait on a person, or one that does not say its kind,
 * reads "Needs you"; a timer's row adds its time from `wake_at` in the row's own time format. Both places that name
 * events (a workflow run's Logs and an agent run's events) name them through the one helper.
 */
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { createI18n, translate, type Language } from "../../i18n";
import { eventLabelOf } from "./events";
import { RawTimeline } from "./RawTimeline";
import { RunTimeline } from "./RunTimeline";
import type { WorkflowRunModel } from "./workflowRun";

const WAKE = "2026-12-25T18:30:00Z";

function waiting(payload: Record<string, unknown> | null, id = "evt_w"): RunEvent {
  return { id, type: "run.run.waiting", payload, time: "2026-12-25T15:00:00Z", run_id: "run_1", seq: 1, epoch: 1 } as unknown as RunEvent;
}

const MODEL = { nodeOfStep: new Map<string, string>() } as unknown as WorkflowRunModel;

function inLanguage(language: Language, node: ReactNode) {
  return render(<I18nextProvider i18n={createI18n(language)}>{node}</I18nextProvider>);
}

/** The words of the one row each timeline shows for `event`, in `language`. */
function rowWords(which: "logs" | "events", event: RunEvent, language: Language = "en"): string {
  const view = inLanguage(language, which === "logs" ? <RunTimeline events={[event]} model={MODEL} onOpenNode={() => {}} /> : <RawTimeline run={undefined} events={[event]} error={false} />);
  const list = screen.getByTestId(which === "logs" ? "workflow-timeline" : "run-events");
  const row = within(list).getAllByRole("listitem")[0];
  const time = row.querySelector("time[datetime='2026-12-25T15:00:00Z']")?.textContent ?? "";
  const words = (row.textContent ?? "").replace(time, "").trim();
  view.unmount();
  return words;
}

const at = (language: Language, iso: string) => new Intl.DateTimeFormat(language, { timeStyle: "medium" }).format(new Date(iso));

test("each wait kind has its own key; a wait on a person keeps Needs you", () => {
  expect(eventLabelOf("run.run.waiting", { wait_kind: "child", child_run_id: "run_c" }).key).toBe("runs.event.run_waiting_child");
  expect(eventLabelOf("run.run.waiting", { wait_kind: "timer", wake_at: WAKE }).key).toBe("runs.event.run_waiting_timer");
  expect(eventLabelOf("run.run.waiting", { wait_kind: "event" }).key).toBe("runs.event.run_waiting_event");
  expect(eventLabelOf("run.run.waiting", { wait_kind: "input" }).key).toBe("runs.event.run_waiting_input");
  expect(eventLabelOf("run.run.waiting", { wait_kind: "pending_action", pending_action_id: "pact_1" }).key).toBe("runs.event.run_waiting");
});

test("a wait that does not say its kind, or names one this build does not know, keeps Needs you", () => {
  for (const payload of [{}, null, undefined, { wait_kind: "" }, { wait_kind: "quorum" }, { wait_kind: 3 }, { wait_kind: "constructor" }, { wait_kind: "toString" }])
    expect(eventLabelOf("run.run.waiting", payload).key, JSON.stringify(payload)).toBe("runs.event.run_waiting");
});

test("every other event keeps its own key, whatever its payload says", () => {
  expect(eventLabelOf("run.run.resumed", { wait_kind: "child" })).toEqual({ key: "runs.event.run_resumed", wakeAt: null });
  expect(eventLabelOf("run.step.waiting", { wait_kind: "timer", wake_at: WAKE })).toEqual({ key: "runs.event.step_waiting", wakeAt: null });
});

test("a timer's wake_at is its time only when it is a valid time", () => {
  expect(eventLabelOf("run.run.waiting", { wait_kind: "timer", wake_at: WAKE }).wakeAt?.toISOString()).toBe("2026-12-25T18:30:00.000Z");
  for (const wake_at of [undefined, null, "", "soon", "2026-13-45T99:00:00Z", 1766687400000, {}])
    expect(eventLabelOf("run.run.waiting", { wait_kind: "timer", wake_at }).wakeAt, String(wake_at)).toBeNull();
  // Only a timer has a time to show.
  expect(eventLabelOf("run.run.waiting", { wait_kind: "child", wake_at: WAKE }).wakeAt).toBeNull();
});

test("the words in en and es", () => {
  const words: [string, string, string][] = [
    ["run_waiting_child", "Waiting for the run it started", "Esperando la ejecución que inició"],
    ["run_waiting_timer", "Waiting until a set time", "Esperando hasta una hora fijada"],
    ["run_waiting_event", "Waiting for an event", "Esperando un evento"],
    ["run_waiting_input", "Waiting for a message", "Esperando un mensaje"],
    ["run_waiting", "Needs you", "Te necesita"],
  ];
  for (const [label, en, es] of words) {
    expect(translate("en", `runs.event.${label}`)).toBe(en);
    expect(translate("es", `runs.event.${label}`)).toBe(es);
  }
});

for (const which of ["logs", "events"] as const) {
  test(`${which === "logs" ? "a workflow run's Logs" : "an agent run's events"} name each wait by its kind`, () => {
    expect(rowWords(which, waiting({ wait_kind: "child", child_run_id: "run_c" }))).toBe("Waiting for the run it started");
    expect(rowWords(which, waiting({ wait_kind: "event" }))).toBe("Waiting for an event");
    expect(rowWords(which, waiting({ wait_kind: "input" }))).toBe("Waiting for a message");
    expect(rowWords(which, waiting({ wait_kind: "pending_action", pending_action_id: "pact_1" }))).toBe("Needs you");
    expect(rowWords(which, waiting({}))).toBe("Needs you");
    expect(rowWords(which, waiting({ wait_kind: "quorum" }))).toBe("Needs you");
    expect(rowWords(which, waiting({ wait_kind: "child" }), "es")).toBe("Esperando la ejecución que inició");
    expect(rowWords(which, waiting({ wait_kind: "pending_action" }), "es")).toBe("Te necesita");
  });

  test(`${which === "logs" ? "a workflow run's Logs" : "an agent run's events"} show a timer's time in the row's own format`, () => {
    expect(rowWords(which, waiting({ wait_kind: "timer", wake_at: WAKE }))).toBe(`Waiting until a set time · ${at("en", WAKE)}`);
    expect(rowWords(which, waiting({ wait_kind: "timer", wake_at: WAKE }), "es")).toBe(`Esperando hasta una hora fijada · ${at("es", WAKE)}`);
    expect(rowWords(which, waiting({ wait_kind: "timer" }))).toBe("Waiting until a set time");
    expect(rowWords(which, waiting({ wait_kind: "timer", wake_at: "soon" }))).toBe("Waiting until a set time");
  });

  test(`${which === "logs" ? "a workflow run's Logs" : "an agent run's events"}: a screen reader hears the same words`, () => {
    inLanguage("en", which === "logs" ? <RunTimeline events={[waiting({ wait_kind: "timer", wake_at: WAKE })]} model={MODEL} onOpenNode={() => {}} /> : <RawTimeline run={undefined} events={[waiting({ wait_kind: "timer", wake_at: WAKE })]} error={false} />);
    const words = screen.getByTestId("event-words");
    expect(words.textContent).toBe(`Waiting until a set time · ${at("en", WAKE)}`);
    // Nothing hides or renames part of it: no aria-label or aria-hidden on the words or inside them.
    expect(words.closest("[aria-label]")?.tagName.toLowerCase()).toBe("ol");
    expect(words.querySelector("[aria-hidden], [aria-label]")).toBeNull();
  });
}
