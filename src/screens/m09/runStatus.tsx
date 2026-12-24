// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's status on M16's six-state badge, shared by the run page, the runs list and the agent page's
 * chat and runs tab, so the three cannot disagree about what a status looks like.
 */
import { CheckCircle2, Hand, Hourglass, LoaderCircle, OctagonX, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import type { Run, RunEvent, RunStatus } from "../../api/runs";
import { reasonKey } from "./events";
import { failureCause } from "./failureCause";
import { StatusBadge, type RunNodeState, type StatusLook } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";

/**
 * M09's eight run statuses on M16's six states (6.8).
 *
 * Two of them are a judgement rather than a translation, and both are deliberate. `queued` and
 * `starting` are both *waiting*: the difference between them is the platform's business, not
 * something a person can act on, and the timeline says which it is (their look, `LOOK_OF`, draws them
 * in the activity tone, as the system working on it). `cancelled` is *skipped* rather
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
 * The finer look of the statuses M16's six do not tell apart (feedback states, approved 2026-12-20):
 * `queued` and `starting` are the system working on it, in the activity tone (an hourglass that turns,
 * a spinner), not a grey wait; `timed_out` is a warning of its own (approved 7c), not a failure: a limit
 * stopped the run, nothing broke. The six-state `STATE_OF` stays for what reads only the state.
 */
export const LOOK_OF: Partial<Record<RunStatus, StatusLook>> = {
  queued: "queued",
  starting: "starting",
  timed_out: "timed_out",
};

/**
 * Each run status's own icon (proposal v1 section 2): the badge keeps M16's six colours, and the icon
 * and the word say which of the eight it is, so no two statuses that share a colour look alike.
 */
export const ICON_OF: Record<RunStatus, LucideIcon> = {
  queued: Hourglass,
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
export function RunStatusBadge({ status, arrived }: { status: RunStatus; arrived?: boolean }) {
  const t = useT();
  // Needs you says the DS's own words (`ds.needs_you`), the one label for a wait on a person everywhere.
  const label = status === "waiting" ? t("ds.needs_you") : t(`runs.status.${status}`);
  return (
    <span data-run-status={status} className="inline-flex">
      <StatusBadge state={STATE_OF[status]} look={LOOK_OF[status]} icon={ICON_OF[status]} label={label} arrived={arrived} />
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
  // A step that failed with an error code (`failureCause`): the cause leads, under its own title, rather
  // than "Something went wrong" over it (oaf-ui#142, A3). `step_failed` says only how the run
  // ended; a reason with words of its own keeps them. A box that stopped (`box_exited`) keeps the
  // operator's wording.
  if (run.status === "failed" && GENERIC_REASONS.has(code) && failureCause(events as RunEvent[])?.code) {
    return { error: { code: STEP_FAILED, message: code, message_key: "runs.failure.step_failed", details: failedDetails(events), request_id: run.id } };
  }
  return { error: { code, message: code, message_key: reasonKey(code), details: failedDetails(events), request_id: run.id } };
}

/**
 * Run reasons whose catalogued words already say what to change, with no failed step behind them: a
 * site the agent may not reach (OpenAgenticFramework#180), or a page the agent was given and never read
 * (oaf-engines#72). `ownWordsOf` reads them as `run`.
 */
const RUN_REASONS_WITH_A_FIX = new Set(["tool.host_not_allowed", "engine.page_not_read"]);

/** The failure code `failureOf` gives a run whose failed step said why: its words are the cause's. */
export const STEP_FAILED = "run.step_failed";
/** `status_reason`s that say how a run ended, not why. */
const GENERIC_REASONS = new Set(["step_failed", "run.failed"]);

/**
 * The failed step's error code, when it says what to do: its catalogued words are the banner's next
 * step in place of "Try again. If it keeps failing, tell whoever runs OAF" (oaf-ui#144, A3). Only the
 * code is read; its words come from the catalogue (`causeKey`), never from the event's free text.
 *
 * - `step`: `failureOf` read a generic reason through the failed step (`STEP_FAILED`); its title is "A
 *   step of this run failed." and the code's words follow it.
 * - `reason`: the run's `status_reason` is the failed step's own error code (`agent_not_pinned`: the
 *   step's agent has no published version). The code names the cause in the title (`errors.<code>`),
 *   so nobody is sent to whoever runs OAF over it.
 *
 * `null` for any other failure (a box that stopped, a limit).
 */
export function ownWordsOf(failure: ApiErrorBody | null, events: readonly RunEvent[]): { code: string; from: "step" | "reason" | "run" } | null {
  if (!failure) return null;
  if (RUN_REASONS_WITH_A_FIX.has(failure.error.code)) return { code: failure.error.code, from: "run" };
  const code = failureCause(events)?.code;
  if (!code) return null;
  if (failure.error.code === STEP_FAILED) return { code, from: "step" };
  if (code === failure.error.code) return { code, from: "reason" };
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
