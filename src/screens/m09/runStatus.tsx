// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's status on M16's six-state badge, shared by the run page, the runs list and the agent page's
 * chat and runs tab, so the three cannot disagree about what a status looks like.
 */
import type { ApiErrorBody } from "../../api/errors";
import type { Run, RunStatus } from "../../api/runs";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";

/**
 * M09's eight run statuses on M16's six states (6.8).
 *
 * Two of them are a judgement rather than a translation, and both are deliberate. `queued` and
 * `starting` are both *waiting*: the difference between them is the platform's business, not
 * something a person can act on, and the timeline says which it is. `cancelled` is *skipped* rather
 * than *failed*: nothing went wrong, the run was simply not done. The exact status is on the badge's
 * container as `data-run-status`, so a test can be precise without inventing words for a person.
 */
export const STATE_OF: Record<RunStatus, RunNodeState> = {
  queued: "waiting",
  starting: "waiting",
  running: "running",
  waiting: "waiting_for_person",
  succeeded: "done",
  failed: "failed",
  cancelled: "skipped",
  timed_out: "failed",
};

/** The badge for one run status, carrying the exact status as `data-run-status`. */
export function RunStatusBadge({ status }: { status: RunStatus }) {
  return (
    <span data-run-status={status} className="inline-flex">
      <StatusBadge state={STATE_OF[status]} />
    </span>
  );
}

/**
 * Why a run did not finish, as the one shape `ApiErrorMessage` shows.
 *
 * The reference is the run id rather than a request id: a run's failure is not the answer to any one
 * request, and "Reference: run_7" is something a person can actually quote.
 */
export function failureOf(run: Run, events: readonly { type: string; payload?: unknown }[] = []): ApiErrorBody | null {
  if (run.status !== "failed" && run.status !== "timed_out") return null;
  const code = run.status_reason ?? run.limit_hit ?? "run.failed";
  return { error: { code, message: code, message_key: `errors.${code}`, details: failedDetails(events), request_id: run.id } };
}

/**
 * The `details` the run's `run.run.failed` event carries, written only when there are any: a run
 * refused because a secret is not assigned names the secret and the agent or workflow there
 * (OpenAgenticFramework#671, M09 item 2). Never a value; `{}` when the event has none.
 */
function failedDetails(events: readonly { type: string; payload?: unknown }[]): Record<string, unknown> {
  const failed = [...events].reverse().find((e) => e.type === "run.run.failed");
  const details = (failed?.payload as { details?: unknown } | undefined)?.details;
  return details !== null && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
}
