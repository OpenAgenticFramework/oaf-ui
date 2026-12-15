// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's status on M16's six-state badge, shared by the run page, the runs list and the agent page's
 * chat and runs tab, so the three cannot disagree about what a status looks like.
 */
import { CheckCircle2, Clock, Hand, LoaderCircle, OctagonX, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import type { Run, RunStatus } from "../../api/runs";
import { StatusBadge, type RunNodeState } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";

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

/**
 * Each run status's own icon (proposal v1 section 2): the badge keeps M16's six colours, and the icon
 * and the word say which of the eight it is, so no two statuses that share a colour look alike.
 */
export const ICON_OF: Record<RunStatus, LucideIcon> = {
  queued: Clock,
  starting: LoaderCircle,
  running: LoaderCircle,
  waiting: Hand,
  succeeded: CheckCircle2,
  failed: XCircle,
  cancelled: OctagonX,
  timed_out: TimerOff,
};

/**
 * The badge for one run status, carrying the exact status as `data-run-status`.
 *
 * The words are the run's own (`runs.status.*`: Queued, Starting, Working, Needs you, Done, Failed,
 * Cancelled, Timed out; decision 9), not the node states' `status.*`: "Needs you" is the one label
 * for a run waiting on a person, and a cancelled run says so rather than "Skipped".
 */
export function RunStatusBadge({ status }: { status: RunStatus }) {
  const t = useT();
  return (
    <span data-run-status={status} className="inline-flex">
      <StatusBadge state={STATE_OF[status]} icon={ICON_OF[status]} label={t(`runs.status.${status}`)} />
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
