// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Show a step in the run's timeline**: a failure's "Show in timeline" link takes the person to that
 * step's rows in the timeline, where the full line of what went wrong stays. No modal (decision 20): the
 * run page opens its Details and the timeline inside it, scrolls to the step's failure row and marks the
 * step's rows.
 *
 * - **On the run page** the link acts in place (`useStepReveal`'s `show`).
 * - **From another page** (the live run card in a chat, the run line over a workflow's canvas) the link
 *   is `timelineHref`: the run page's address with `?step=<step id>`, which the run page reads when it
 *   opens and treats as the same request.
 */
import { useCallback, useState } from "react";
import type { RunEvent } from "../../api/runs";

/** One request to show a step: `n` changes on each press, so pressing it again scrolls again. */
export interface StepReveal {
  runId: string;
  step: string;
  n: number;
  /** Pressed on this page ("Show in timeline"), not read from the address it opened with. */
  pressed?: boolean;
}

/** The address of the run page that opens with a step shown in its timeline. */
export function timelineHref(runId: string, step: string): string {
  return `/runs/${encodeURIComponent(runId)}?step=${encodeURIComponent(step)}`;
}

/** The step an event belongs to, when its payload names one. */
export function stepOf(event: Pick<RunEvent, "payload">): string | null {
  const id = (event.payload as Record<string, unknown> | undefined)?.step_id;
  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * The row to scroll to for a step: its last failure (the line before it is what the step logged), or none.
 * Only the failure, so that when the events arrive in batches the page scrolls once, when the failure is
 * there, and not to a row that stops being the one a moment later. A step with no failure is marked
 * without a scroll.
 */
export function revealRowOf(events: readonly Pick<RunEvent, "id" | "type" | "payload">[], step: string): string | null {
  let failed: string | null = null;
  for (const event of events) if (event.type === "run.step.failed" && stepOf(event) === step) failed = event.id;
  return failed;
}

/** The step the address asks for (`?step=`), or null. */
function stepFromAddress(): string | null {
  const step = new URLSearchParams(window.location.search).get("step");
  return step !== null && step !== "" ? step : null;
}

/**
 * The run page's request to show a step: the address's `?step=` when it opened with one, then each press
 * of a failure's link. A request made for another run does not carry over to this one.
 */
export function useStepReveal(runId: string): [reveal: StepReveal | null, show: (step: string) => void] {
  const [request, setRequest] = useState<StepReveal | null>(() => {
    const step = stepFromAddress();
    return step === null ? null : { runId, step, n: 1 };
  });
  const show = useCallback((step: string) => setRequest((current) => ({ runId, step, n: (current?.n ?? 0) + 1, pressed: true })), [runId]);
  return [request?.runId === runId ? request : null, show];
}
