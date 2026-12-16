// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's status on M16's six-state badge, shared by the run page, the runs list and the agent page's
 * chat and runs tab, so the three cannot disagree about what a status looks like.
 */
import { CheckCircle2, Clock, Hand, LoaderCircle, OctagonX, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import type { Run, RunEvent, RunStatus } from "../../api/runs";
import { failureCause } from "./failureCause";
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
  // A step that failed and said why (`failureCause`): the cause leads, under its own title, rather than
  // "Something went wrong" over it (oaf-ui#142, A3). `step_failed` says only how the run
  // ended; a reason with words of its own keeps them. A box that stopped (`box_exited`) keeps the
  // operator's wording: its last log line is not a cause a person acts on.
  if (run.status === "failed" && GENERIC_REASONS.has(code) && failureCause(events as RunEvent[])?.text) {
    return { error: { code: STEP_FAILED, message: code, message_key: "runs.failure.step_failed", details: failedDetails(events), request_id: run.id } };
  }
  return { error: { code, message: code, message_key: reasonKey(code), details: failedDetails(events), request_id: run.id } };
}

/**
 * The catalogue key for a failure code. An API error code names its module (`run.not_found`, under
 * `errors.*`); a run's `status_reason` is the orchestrator's bare word (`agent_not_pinned`,
 * `box_exited`), whose words, where the UI has them, are the run page's own (`runs.failure.reason.*`;
 * oaf-ui#144, A3). A code with no words reads "Something went wrong." as before.
 */
export function reasonKey(code: string): string {
  return code.includes(".") ? `errors.${code}` : `runs.failure.reason.${code}`;
}

/** The failure code `failureOf` gives a run whose failed step said why: its words are the cause's. */
export const STEP_FAILED = "run.step_failed";
/** `status_reason`s that say how a run ended, not why. */
const GENERIC_REASONS = new Set(["step_failed", "run.failed"]);

/**
 * The run's own words for a failure, when they say what to do: the banner's next step in place of "Try
 * again. If it keeps failing, tell whoever runs OAF" (oaf-ui#144, A3).
 *
 * - `step`: `failureOf` read a generic reason through the failed step (`STEP_FAILED`); its title is "A
 *   step of this run failed." and the words follow it.
 * - `reason`: the run's `status_reason` is the failed step's own error code (`agent_not_pinned`: the
 *   step's agent has no published version). The code names the cause in the title (`errors.<code>`);
 *   the step's words say what to change, so nobody is sent to whoever runs OAF over it.
 *
 * `null` for any other failure (a box that stopped, a limit): its words, if any, stay the cause under
 * the generic next step.
 */
export function ownWordsOf(failure: ApiErrorBody | null, events: readonly RunEvent[]): { text: string; from: "step" | "reason" } | null {
  if (!failure) return null;
  const cause = failureCause(events);
  if (!cause?.text) return null;
  if (failure.error.code === STEP_FAILED) return { text: cause.text, from: "step" };
  if (cause.code !== null && cause.code === failure.error.code) return { text: cause.text, from: "reason" };
  return null;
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
