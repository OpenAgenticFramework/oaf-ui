// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Why a run failed, in its own words** (OpenAgenticFramework#652): the step it failed at and the
 * last thing that said what went wrong, read from the run's events.
 *
 * The run's `status_reason` is a code (`box_exited`, `step_failed`) that says *how* it ended; the
 * cause is in the events: a `run.step.failed` with no retry left carries the step and its error, and
 * the run's log usually has the line the box wrote as it stopped (`oaf-box: stopping with exit 70:
 * …`). Read by `RunFailureCause`, which the run page loads lazily inside its failure alert.
 *
 * - **The step**: the failed step's node (the event's `node_id`, or the node its `run.step.started`
 *   named), else the `failed_node` / `failed_step` the run's own failure carries, else a step that was
 *   still open when the run ended (the box stopped under it).
 * - **The words**: what a code step raised, from the end of its own traceback ("The code in this step
 *   raised an error" alone sends nobody anywhere; oaf-ui#78), else the failed step's error message, else the run's failure error message, else the
 *   last log line. Text as it came, capped at `MAX_CAUSE_CHARS`; rendered as text, never markup.
 */
import type { RunEvent } from "../../api/runs";

export const MAX_CAUSE_CHARS = 500;

export interface FailureCause {
  /** The node the run failed at, when the events say. */
  node: string | null;
  /** The failed step's error code, when it had one. */
  code: string | null;
  /** The failure in words: an error message or the last log line. */
  text: string | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function errorParts(error: unknown): { code: string | null; message: string | null } {
  if (typeof error === "string") return { code: str(error), message: null };
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; message?: unknown };
    return { code: str(e.code), message: str(e.message) };
  }
  return { code: null, message: null };
}

/** What a Python traceback ends on, after its indented frames. A `ValueError` is a message somebody wrote, so it stands alone. */
function raised(log: string | undefined): string | null {
  if (!log?.startsWith("Traceback (most recent call last)")) return null;
  const lines = log.split("\n");
  const frames = lines.reduce((at, line, i) => (line.startsWith("  ") ? i : at), -1);
  return str(lines.slice(frames + 1).join("\n").trim().replace(/^ValueError: /, ""));
}

export function failureCause(events: readonly RunEvent[]): FailureCause | null {
  const nodeOfStep = new Map<string, string>();
  const logOfStep = new Map<string, string>();
  const open = new Map<string, string>(); // step id -> node, steps started and not ended
  let failed: { node: string | null; code: string | null; message: string | null } | null = null;
  let runFailure: { node: string | null; code: string | null; message: string | null } | null = null;
  let lastOpen: string | null = null;
  let lastLog: string | null = null;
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
        const { code, message } = errorParts(p.error);
        failed = { node: str(p.node_id) ?? (step ? (nodeOfStep.get(step) ?? null) : null), code, message: (code === "step.code_error" && step ? raised(logOfStep.get(step)) : null) ?? message };
        break;
      }
      case "run.log.appended": {
        const line = str(p.line);
        if (line !== null) lastLog = line;
        if (line !== null && step) logOfStep.set(step, line);
        break;
      }
      case "run.run.failed":
      case "run.run.timed_out": {
        const failedStep = str(p.failed_step);
        const { code, message } = errorParts(p.error);
        runFailure = { node: str(p.failed_node) ?? (failedStep ? (nodeOfStep.get(failedStep) ?? null) : null), code, message };
        const stillOpen = [...open.values()];
        lastOpen = stillOpen.length > 0 ? stillOpen[stillOpen.length - 1] : null;
        break;
      }
    }
  }
  const node = failed?.node ?? runFailure?.node ?? lastOpen;
  const code = failed?.code ?? runFailure?.code ?? null;
  const words = failed?.message ?? runFailure?.message ?? lastLog;
  const text = words === null ? null : words.length > MAX_CAUSE_CHARS ? `${words.slice(0, MAX_CAUSE_CHARS)}…` : words;
  if (node === null && code === null && text === null) return null;
  return { node, code, text };
}
