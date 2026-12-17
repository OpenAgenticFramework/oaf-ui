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
 */
import type { RunEvent } from "../../api/runs";
import { reasonKey } from "./events";

export interface FailureCause {
  /** The node the run failed at, when the events say. */
  node: string | null;
  /** The failed step's (else the run's) error code, when it had one. */
  code: string | null;
}

/** What a failure code with no words in the catalogue reads as. */
export const UNKNOWN_CAUSE_KEY = "runs.failure.cause_unknown";

/** The catalogue key for a failure code: its own words when the catalogue has them, else the generic ones. */
export function causeKey(code: string, exists: (key: string) => boolean): string {
  const key = reasonKey(code);
  return exists(key) ? key : UNKNOWN_CAUSE_KEY;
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
        if (p.will_retry === true) break;
        if (step) open.delete(step);
        failed = { node: str(p.node_id) ?? (step ? (nodeOfStep.get(step) ?? null) : null), code: errorCode(p.error) };
        break;
      }
      case "run.run.failed":
      case "run.run.timed_out": {
        const failedStep = str(p.failed_step);
        runFailure = { node: str(p.failed_node) ?? (failedStep ? (nodeOfStep.get(failedStep) ?? null) : null), code: errorCode(p.error) };
        const stillOpen = [...open.values()];
        lastOpen = stillOpen.length > 0 ? stillOpen[stillOpen.length - 1] : null;
        break;
      }
    }
  }
  const node = failed?.node ?? runFailure?.node ?? lastOpen;
  const code = failed?.code ?? runFailure?.code ?? null;
  if (node === null && code === null) return null;
  return { node, code };
}
