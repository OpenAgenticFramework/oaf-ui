// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Why a run failed**, read from the run's events (OpenAgenticFramework#652): the step it failed at
 * and the error code that says what went wrong.
 *
 * The run's `status_reason` is a code (`box_exited`, `step_failed`) that says *how* it ended; the
 * cause is in the events: a `run.step.failed` with no retry left carries the step and its error, and
 * the run's own failure carries its error. Read by `RunFailureCause`, which the run page loads lazily
 * inside its failure alert.
 *
 * - **The step**: the failed step's node (the event's `node_id`, or the node its `run.step.started`
 *   named), else the `failed_node` / `failed_step` the run's own failure carries, else a step that was
 *   still open when the run ended (the box stopped under it).
 * - **The code**: the failed step's error code, else the run's failure error code. Only the code is
 *   read: a person sees the catalogue's words for it (`causeWords`), never the free text an engine,
 *   a provider or a box sent beside it, which can carry anything, a credential included. The run's
 *   log, with its own lines, stays in the run's timeline.
 * - **The exception type** (`exceptionTypeOf`), for a code step that raised: a seam, not a reading of
 *   text. It is the structured `error.details.exception_type` when the event carries one and it is a
 *   plain identifier, and nothing otherwise. The type is never taken from the free message or from a
 *   traceback; until the contract carries the field nothing shows it.
 * - **The step** the failure belongs to (`step`), so the failure can link to that step's rows in the
 *   run's timeline (`stepReveal.ts`), where the full line stays.
 */
import type { RunEvent } from "../../api/runs";
import { reasonKey } from "./events";

export interface FailureCause {
  /** The node the run failed at, when the events say. */
  node: string | null;
  /** The failed step's (else the run's) error code, when it had one. */
  code: string | null;
  /**
   * The id of the step that failed, when the events name it and the timeline has a failure row for it to
   * scroll to (`revealRowOf`). A step only the run's own failure names, with no row of its own, is null:
   * a link to it would mark rows and move nothing.
   */
  step: string | null;
  /** The exception a code step raised (`KeyError`), only from the structured field and only when valid. */
  exceptionType: string | null;
}

/** The code a code step's failure carries: the only one whose exception type is read. */
export const CODE_ERROR = "step.code_error";

/** The longest exception type shown. Python's longest standard names are under 40 characters. */
export const EXCEPTION_TYPE_MAX = 64;

// Letters, digits and underscores, with dots between parts (`json.JSONDecodeError`); no part starts with a digit.
const EXCEPTION_TYPE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

/**
 * The exception type from a step error's structured `details.exception_type`, or null. A plain identifier
 * (letters, digits, underscores, dots) of at most `EXCEPTION_TYPE_MAX` characters; anything else (a message,
 * a sentence, markup, a path, a non-string) is dropped, never trimmed into shape. Nothing else of the
 * error is read: the free `message` and any traceback stay out of it.
 */
export function exceptionTypeOf(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const details = (error as { details?: unknown }).details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  const type = (details as { exception_type?: unknown }).exception_type;
  return typeof type === "string" && type.length <= EXCEPTION_TYPE_MAX && EXCEPTION_TYPE.test(type) ? type : null;
}

/** What a failure code with no words in the catalogue reads as. */
export const UNKNOWN_CAUSE_KEY = "runs.failure.cause_unknown";

/** The catalogue key for a failure code: its own words when the catalogue has them, else the generic ones. */
export function causeKey(code: string, exists: (key: string) => boolean): string {
  const key = reasonKey(code);
  return exists(key) ? key : UNKNOWN_CAUSE_KEY;
}

/** A failure the timeline can show: a code step's own failure, at a step the events name. */
export function showsInTimeline(cause: FailureCause | null): cause is FailureCause & { step: string } {
  return cause !== null && cause.code === CODE_ERROR && cause.step !== null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** The error's code. A bare string is a code; an object's `message` is never read. */
function errorCode(error: unknown): string | null {
  if (typeof error === "string") return str(error);
  if (error && typeof error === "object") return str((error as { code?: unknown }).code);
  return null;
}

export function failureCause(events: readonly RunEvent[]): FailureCause | null {
  const nodeOfStep = new Map<string, string>();
  const open = new Map<string, string>(); // step id -> node, steps started and not ended
  let failed: FailureCause | null = null;
  let runFailure: FailureCause | null = null;
  let lastOpen: string | null = null;
  // Steps with a failure row in the timeline (a retried failure is a row too).
  const withRow = new Set<string>();
  for (const event of events) {
    const p = (event.payload ?? {}) as Record<string, unknown>;
    const step = str(p.step_id);
    switch (event.type) {
      case "run.step.started": {
        const node = str(p.node_id);
        if (step && node) {
          nodeOfStep.set(step, node);
          open.set(step, node);
        }
        break;
      }
      case "run.step.succeeded":
      case "run.step.skipped":
        if (step) open.delete(step);
        break;
      case "run.step.failed": {
        if (step) withRow.add(step);
        if (p.will_retry === true) break;
        if (step) open.delete(step);
        const code = errorCode(p.error);
        failed = { node: str(p.node_id) ?? (step ? (nodeOfStep.get(step) ?? null) : null), code, step, exceptionType: code === CODE_ERROR ? exceptionTypeOf(p.error) : null };
        break;
      }
      case "run.run.failed":
      case "run.run.timed_out": {
        const failedStep = str(p.failed_step);
        runFailure = { node: str(p.failed_node) ?? (failedStep ? (nodeOfStep.get(failedStep) ?? null) : null), code: errorCode(p.error), step: failedStep, exceptionType: null };
        const stillOpen = [...open.values()];
        lastOpen = stillOpen.length > 0 ? stillOpen[stillOpen.length - 1] : null;
        break;
      }
    }
  }
  const node = failed?.node ?? runFailure?.node ?? lastOpen;
  const code = failed?.code ?? runFailure?.code ?? null;
  if (node === null && code === null) return null;
  const runStep = runFailure?.step ?? null;
  return { node, code, step: failed ? failed.step : runStep !== null && withRow.has(runStep) ? runStep : null, exceptionType: failed?.exceptionType ?? null };
}
