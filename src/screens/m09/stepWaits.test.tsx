// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Runs step 2j: a `run.step.waiting` row says what its step waits for, from its payload's `kind` (oaf-orchestrator
 * `frontier.py`: `children`, `timer`, `event`, `pending_action`); a kind it does not say, or one this build does not
 * know, reads a neutral "Waiting", since the run's own row after it keeps "Needs you" for a person. And a timer row
 * from 2i shows its date when it is due on another day than the row's own, both in the browser's zone.
 */
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { RunEvent } from "../../api/runs";
import { createI18n, translate, type Language } from "../../i18n";
import { eventLabelOf } from "./events";
import { RawTimeline } from "./RawTimeline";
import { RunTimeline } from "./RunTimeline";
import type { WorkflowRunModel } from "./workflowRun";

// A zone pinned for the day tests: Santiago is UTC-3 in December, so a local day and a UTC day differ by three hours.
const ZONE = "America/Santiago";
let before: string | undefined;
beforeAll(() => {
  before = process.env.TZ;
  process.env.TZ = ZONE;
});
afterAll(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

const AT = "2026-12-25T15:00:00Z";

function event(type: string, payload: Record<string, unknown> | null, time = AT): RunEvent {
  return { id: `evt_${type}`, type, payload, time, run_id: "run_1", seq: 1, epoch: 1 } as unknown as RunEvent;
}
const stepWait = (payload: Record<string, unknown> | null) => event("run.step.waiting", payload);

const MODEL = { nodeOfStep: new Map<string, string>() } as unknown as WorkflowRunModel;

function inLanguage(language: Language, node: ReactNode) {
  return render(<I18nextProvider i18n={createI18n(language)}>{node}</I18nextProvider>);
}

/** A row's words (`event-words`) and, on a workflow run's Logs, the whole row without its time. */
function row(which: "logs" | "events", e: RunEvent, language: Language = "en"): { words: string; text: string } {
  const view = inLanguage(language, which === "logs" ? <RunTimeline events={[e]} model={MODEL} onOpenNode={() => {}} /> : <RawTimeline run={undefined} events={[e]} error={false} />);
  const item = within(screen.getByTestId(which === "logs" ? "workflow-timeline" : "run-events")).getAllByRole("listitem")[0];
  const words = within(item).getByTestId("event-words").textContent ?? "";
  const time = item.querySelector("time")?.textContent ?? "";
  const text = (item.textContent ?? "").replace(time, "").trim();
  view.unmount();
  return { words, text };
}

const STEP = { step_id: "stp_sign_off", node_id: "sign_off" };

test("each step wait kind has its key; children keeps today's", () => {
  expect(eventLabelOf("run.step.waiting", { ...STEP, kind: "children" }).key).toBe("runs.event.step_waiting");
  expect(eventLabelOf("run.step.waiting", { ...STEP, kind: "pending_action" }).key).toBe("runs.event.step_waiting_person");
  expect(eventLabelOf("run.step.waiting", { ...STEP, kind: "timer" }).key).toBe("runs.event.step_waiting_timer");
  expect(eventLabelOf("run.step.waiting", { ...STEP, kind: "event" }).key).toBe("runs.event.step_waiting_event");
});

test("a step wait that does not say its kind, or names one this build does not know, reads Waiting", () => {
  for (const payload of [STEP, null, undefined, { ...STEP, kind: "" }, { ...STEP, kind: 3 }, { ...STEP, kind: "quorum" }, { ...STEP, kind: "child" }, { ...STEP, kind: "constructor" }, { ...STEP, kind: "toString" }])
    expect(eventLabelOf("run.step.waiting", payload), JSON.stringify(payload)).toEqual({ key: "runs.event.step_waiting_any", wakeAt: null });
});

test("the step wait words in en and es", () => {
  const words: [string, string, string][] = [
    ["step_waiting", "Waiting for another run", "Esperando otra ejecución"],
    ["step_waiting_person", "Waiting for a person", "Esperando a una persona"],
    ["step_waiting_timer", "Waiting until a set time", "Esperando hasta una hora fijada"],
    ["step_waiting_event", "Waiting for an event", "Esperando un evento"],
    ["step_waiting_any", "Waiting", "En espera"],
  ];
  for (const [label, en, es] of words) {
    expect(translate("en", `runs.event.${label}`)).toBe(en);
    expect(translate("es", `runs.event.${label}`)).toBe(es);
  }
});

for (const which of ["logs", "events"] as const) {
  const name = which === "logs" ? "a workflow run's Logs" : "an agent run's events";

  test(`${name} name each step wait by its kind`, () => {
    expect(row(which, stepWait({ ...STEP, kind: "children" })).words).toBe("Waiting for another run");
    expect(row(which, stepWait({ ...STEP, kind: "pending_action" })).words).toBe("Waiting for a person");
    expect(row(which, stepWait({ ...STEP, kind: "timer" })).words).toBe("Waiting until a set time");
    expect(row(which, stepWait({ ...STEP, kind: "event" })).words).toBe("Waiting for an event");
    expect(row(which, stepWait({ ...STEP, kind: "quorum" })).words).toBe("Waiting");
    expect(row(which, stepWait(STEP)).words).toBe("Waiting");
    expect(row(which, stepWait({ ...STEP, kind: "pending_action" }), "es").words).toBe("Esperando a una persona");
    expect(row(which, stepWait({ ...STEP, kind: "quorum" }), "es").words).toBe("En espera");
  });

  test(`${name}: a timer due the same local day shows its time only, another local day its date too`, () => {
    const time = (lang: string, iso: string) => new Intl.DateTimeFormat(lang, { timeStyle: "medium" }).format(new Date(iso));
    const dated = (lang: string, iso: string) => new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(iso));
    const timer = (at: string, wake_at: string) => event("run.run.waiting", { wait_kind: "timer", wake_at }, at);
    // Same day: 12:00 and 18:30 local on Dec 25.
    expect(row(which, timer("2026-12-25T15:00:00Z", "2026-12-25T21:30:00Z")).words).toBe(`Waiting until a set time · ${time("en", "2026-12-25T21:30:00Z")}`);
    // A later day.
    const later = row(which, timer("2026-12-25T15:00:00Z", "2026-12-27T12:00:00Z")).words;
    expect(later).toBe(`Waiting until a set time · ${dated("en", "2026-12-27T12:00:00Z")}`);
    expect(later).toContain("Dec 27, 2026");
    expect(row(which, timer("2026-12-25T15:00:00Z", "2026-12-27T12:00:00Z"), "es").words).toBe(`Esperando hasta una hora fijada · ${dated("es", "2026-12-27T12:00:00Z")}`);
    // Across the zone's midnight: a row at 23:30 local (Dec 26 in UTC) and a wake at 00:30 the next local day (also Dec 26 in UTC).
    expect(row(which, timer("2026-12-26T02:30:00Z", "2026-12-26T03:30:00Z")).words).toBe(`Waiting until a set time · ${dated("en", "2026-12-26T03:30:00Z")}`);
    // The reverse: UTC days differ (Dec 25 and Dec 26) but both are Dec 25 here, at 20:00 and 22:00 local.
    expect(row(which, timer("2026-12-25T23:00:00Z", "2026-12-26T01:00:00Z")).words).toBe(`Waiting until a set time · ${time("en", "2026-12-26T01:00:00Z")}`);
  });
}

test("a workflow run's Logs keep the step's name after its words", () => {
  const { text } = row("logs", stepWait({ ...STEP, kind: "pending_action" }));
  expect(text).toBe("Waiting for a personsign_off");
});
