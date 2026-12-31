// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the run page reads out of a run's events and output, as plain functions a test can hold still.
 *
 * **Everything here that came from a repository is untrusted** (M05 *Untrusted results*): a path the
 * agent chose, a tool's error, a pull request the forge answered with. None of it is ever handed to
 * the page as markup — React renders these values as text — and the one value that becomes an
 * attribute, the pull request's address, is admitted only as an absolute `http:` or `https:` URL.
 */
import type { Run, RunEvent } from "../../api/runs";
import { safeHttpUrl } from "../../ds/patterns/markdownShared";
import type en from "../../i18n/en.json";

/**
 * A run event's catalogue key: the declared type's entry in `EVENT_LABEL`, and for a type this build
 * does not know, the same shape derived from its name (`run.engine.started` -> `runs.event.engine_started`;
 * the `run.` every type starts with carries nothing), which the timeline shows only if the catalogue has it.
 */
export function eventKey(type: string): string {
  const label = Object.hasOwn(EVENT_LABEL, type) ? EVENT_LABEL[type as M09EventType] : type.replace(/^run\./, "").replace(/\./g, "_");
  return `runs.event.${label}`;
}

/**
 * What a `run.run.waiting` waits for, by its payload's `wait_kind` (M09 `waits`), when nobody has to act: the run
 * its step started, a set time, an outside event, a message in a conversation (the words the conversation badge
 * uses). `pending_action`, a missing kind and a kind this build does not know keep "Needs you", the header's rule
 * too (`waitHintOf`): a wait that does not say what it is may be a real approval.
 */
const WAIT_LABEL: Record<string, EventLabel> = {
  child: "run_waiting_child",
  timer: "run_waiting_timer",
  event: "run_waiting_event",
  input: "run_waiting_input",
};

/**
 * What a step waits for, by its `run.step.waiting` payload's `kind` (runs step 2j; oaf-orchestrator `frontier.py`:
 * `children`, `timer`, `event`, `pending_action`; M09's event table does not list this event). `children` keeps its
 * words, the run(s) it started. A kind it does not say, or one this build does not know, reads a neutral "Waiting":
 * the run's own wait row after it keeps "Needs you" when it may be a person's turn, so the step row need not guess.
 */
const STEP_WAIT_LABEL: Record<string, EventLabel> = {
  children: "step_waiting",
  pending_action: "step_waiting_person",
  timer: "step_waiting_timer",
  event: "step_waiting_event",
};

/**
 * An event's catalogue key from its type and payload (runs steps 2i and 2j): `eventKey`, except that a run's wait
 * and a step's wait are named by what they wait for. `wakeAt` is a run timer's time, only when `wake_at` is a valid
 * time.
 */
export function eventLabelOf(type: string, payload: unknown): { key: string; wakeAt: Date | null } {
  const p = payload !== null && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  if (type === "run.step.waiting") {
    const kind = typeof p.kind === "string" && Object.hasOwn(STEP_WAIT_LABEL, p.kind) ? p.kind : null;
    return { key: `runs.event.${kind === null ? "step_waiting_any" : STEP_WAIT_LABEL[kind]}`, wakeAt: null };
  }
  if (type !== "run.run.waiting") return { key: eventKey(type), wakeAt: null };
  const kind = typeof p.wait_kind === "string" && Object.hasOwn(WAIT_LABEL, p.wait_kind) ? p.wait_kind : null;
  if (kind === null) return { key: eventKey(type), wakeAt: null };
  const wake = kind === "timer" && typeof p.wake_at === "string" ? new Date(p.wake_at) : null;
  return { key: `runs.event.${WAIT_LABEL[kind]}`, wakeAt: wake !== null && Number.isFinite(wake.getTime()) ? wake : null };
}

/** Whether two moments fall on the same calendar day in the browser's zone. */
function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * An event's words on a timeline, the same in both (a workflow run's Logs and an agent run's events): its key's
 * words, or its type when the catalogue has none, and a timer's time in the row's own format (`time`). A timer due
 * on another day than the row's own (both in the browser's zone) shows its date too, in the same language (runs step
 * 2j), so one due tomorrow does not read like one due today.
 */
export function eventWords(event: RunEvent, t: (key: string) => string, exists: (key: string) => boolean, time: Intl.DateTimeFormat): string {
  const { key, wakeAt } = eventLabelOf(event.type, event.payload);
  const words = exists(key) ? t(key) : event.type;
  if (wakeAt === null) return words;
  if (sameLocalDay(wakeAt, new Date(event.time))) return `${words} · ${time.format(wakeAt)}`;
  const dated = new Intl.DateTimeFormat(time.resolvedOptions().locale, { dateStyle: "medium", timeStyle: "medium" });
  return `${words} · ${dated.format(wakeAt)}`;
}

/** A label the catalogue has for a run event, `runs.event.<label>`. */
type EventLabel = keyof (typeof en)["runs"]["event"];

/**
 * The words for every run event type M09 declares (contract section 4, *Emitted*), one entry each.
 *
 * A `Record` keyed by the declared types rather than a list, for the reason `OVER` in `api/runs.ts`
 * is one: the claim worth making is **completeness**. The API types a run event's `type` as a plain
 * string, so the union below is copied from the contract, and the events test holds it to that
 * table both ways. With the union fixed, a declared type with no entry here is a typecheck failure,
 * and an entry naming a label `en.json` does not have is one too; the test adds Spanish. Without
 * this, `run.pending_action.created` reached the timeline as its raw dotted name in both languages.
 * `run.run.cancel_requested` is the one type the contract's table does not list: the orchestrator emits it
 * when a run is asked to cancel (oaf-ui#168).
 */
export type M09EventType =
  | "run.run.queued"
  | "run.run.starting"
  | "run.run.started"
  | "run.run.waiting"
  | "run.run.resumed"
  | "run.run.paused"
  | "run.run.succeeded"
  | "run.run.failed"
  | "run.run.cancel_requested"
  | "run.run.cancelled"
  | "run.run.timed_out"
  | "run.step.started"
  | "run.step.succeeded"
  | "run.step.failed"
  | "run.step.skipped"
  | "run.log.appended"
  | "run.engine.started"
  | "run.engine.finished"
  | "run.engine.failed"
  | "run.limit.reached"
  | "run.output.produced"
  | "run.llm_call.started"
  | "run.llm_call.completed"
  | "run.tool_call.started"
  | "run.tool_call.completed"
  | "run.progress.reported"
  | "run.input.received"
  | "run.input.accepted"
  | "run.input.marked_untrusted"
  | "run.operation.intended"
  | "run.operation.succeeded"
  | "run.operation.failed"
  | "run.operation.outcome_unknown"
  | "run.operation.reconciled"
  | "run.child.started"
  | "run.child.resolved"
  | "run.child_result.ignored"
  | "run.pending_action.created"
  | "run.pending_action.approved"
  | "run.pending_action.rejected"
  | "run.pending_action.expired"
  | "run.pending_action.cancelled"
  | "run.box.lost";

export const EVENT_LABEL: Record<M09EventType, EventLabel> = {
  "run.run.queued": "run_queued",
  "run.run.starting": "run_starting",
  "run.run.started": "run_started",
  "run.run.waiting": "run_waiting",
  "run.run.resumed": "run_resumed",
  "run.run.paused": "run_paused",
  "run.run.succeeded": "run_succeeded",
  "run.run.failed": "run_failed",
  "run.run.cancel_requested": "run_cancel_requested",
  "run.run.cancelled": "run_cancelled",
  "run.run.timed_out": "run_timed_out",
  "run.step.started": "step_started",
  "run.step.succeeded": "step_succeeded",
  "run.step.failed": "step_failed",
  "run.step.skipped": "step_skipped",
  "run.log.appended": "log_appended",
  "run.engine.started": "engine_started",
  "run.engine.finished": "engine_finished",
  "run.engine.failed": "engine_failed",
  "run.limit.reached": "limit_reached",
  "run.output.produced": "output_produced",
  "run.llm_call.started": "llm_call_started",
  "run.llm_call.completed": "llm_call_completed",
  "run.tool_call.started": "tool_call_started",
  "run.tool_call.completed": "tool_call_completed",
  "run.progress.reported": "progress_reported",
  "run.input.received": "input_received",
  "run.input.accepted": "input_accepted",
  "run.input.marked_untrusted": "input_marked_untrusted",
  "run.operation.intended": "operation_intended",
  "run.operation.succeeded": "operation_succeeded",
  "run.operation.failed": "operation_failed",
  "run.operation.outcome_unknown": "operation_outcome_unknown",
  "run.operation.reconciled": "operation_reconciled",
  "run.child.started": "child_started",
  "run.child.resolved": "child_resolved",
  "run.child_result.ignored": "child_result_ignored",
  "run.pending_action.created": "pending_action_created",
  "run.pending_action.approved": "pending_action_approved",
  "run.pending_action.rejected": "pending_action_rejected",
  "run.pending_action.expired": "pending_action_expired",
  "run.pending_action.cancelled": "pending_action_cancelled",
  "run.box.lost": "box_lost",
};

/** Every run event type M09 declares, in the contract's order. */
export const M09_EVENT_TYPES: readonly M09EventType[] = Object.keys(EVENT_LABEL) as M09EventType[];

/**
 * Which payload field each event type puts on the timeline beside its own name, and whether that
 * field is a **code** (shown through the catalogue) or **text** (shown as it came).
 *
 * Named per type rather than found by trying field names in order, and that is the whole point. The
 * first version scanned for `line`, then `message`, then `reason`, then `code` — so a
 * `run.engine.failed` carrying `{code, message}` put the service's free-text `message` on screen,
 * which is exactly what rule 10 forbids and exactly where a provider's reply can arrive with a
 * credential in it. The types whose text is *meant* to be read — a log line, a progress message and
 * the model a step used — say so here, and nothing else can reach a person by accident. Why a box
 * stopped is a code too: the runner's reason is not text for a person.
 */
const DETAIL_OF: Record<string, { field: string; kind: "code" | "text" }> = {
  "run.log.appended": { field: "line", kind: "text" },
  "run.progress.reported": { field: "message", kind: "text" },
  "run.engine.started": { field: "model", kind: "text" },
  "run.llm_call.completed": { field: "requested_model", kind: "text" },
  "run.run.failed": { field: "reason", kind: "code" },
  "run.engine.failed": { field: "code", kind: "code" },
  "run.limit.reached": { field: "limit", kind: "code" },
  "run.run.timed_out": { field: "limit", kind: "code" },
  "run.run.cancelled": { field: "reason", kind: "code" },
  // OpenAgenticFramework#652: why the sealed box stopped, as the runner reported it (an exit status reads as one).
  "run.box.exited": { field: "reason", kind: "code" },
  "run.box.lost": { field: "reason", kind: "code" },
};

/** How a box's runner says it stopped with an exit status: `exit_70` (also `exit 70`). */
const EXIT_STATUS = /^exit[_ ](\d{1,3})$/;

/**
 * The detail beside an event's name. `exit`: a box that stopped with an exit status, which reads
 * "exit code 70" rather than the runner's `exit_70` (oaf-ui#144, N3).
 */
export function eventDetail(event: RunEvent): { value: string; kind: "code" | "text" | "exit" } | null {
  const detail = DETAIL_OF[event.type];
  if (!detail) return null;
  const value = (event.payload as Record<string, unknown>)[detail.field];
  if (typeof value !== "string" || value === "") return null;
  const exit = (event.type === "run.box.exited" || event.type === "run.box.lost") && EXIT_STATUS.exec(value);
  if (exit) return { value: exit[1], kind: "exit" };
  return { value, kind: detail.kind };
}

/** A code as a code: what a service can send in a code field that is safe to show as it came. */
const CODE_SHAPE = /^[A-Za-z0-9._-]{1,64}$/;

/**
 * An event's detail in words, the same in both timelines: a code through the catalogue when it has
 * words, an exit status as one. A code with no words shows as itself only when it looks like a code;
 * anything else in a code field (free text a service put there) reads as the generic words.
 */
export function detailText(detail: NonNullable<ReturnType<typeof eventDetail>>, t: (key: string, vars?: Record<string, unknown>) => string, exists: (key: string) => boolean): string {
  if (detail.kind === "exit") return t("runs.event.exit_code", { code: detail.value });
  if (detail.kind === "text") return detail.value;
  if (exists(reasonKey(detail.value))) return t(reasonKey(detail.value));
  return CODE_SHAPE.test(detail.value) ? detail.value : t("runs.failure.cause_unknown");
}

/**
 * The catalogue key for a failure code. An API error code names its module (`run.not_found`, under
 * `errors.*`); a run's `status_reason` is the orchestrator's bare word (`agent_not_pinned`,
 * `box_exited`), whose words, where the UI has them, are the run page's own (`runs.failure.reason.*`;
 * oaf-ui#144, A3). A code with no words reads as the unknown error (DS-9).
 */
export function reasonKey(code: string): string {
  return code.includes(".") ? `errors.${code}` : `runs.failure.reason.${code}`;
}


/** The longest path a tool row shows; the box allows 4096, which no row needs. */
export const MAX_PATH_SHOWN = 200;

/**
 * One tool call as a timeline row: which tool, how it went, the file it touched for `files.*`, and
 * the error **code** when it failed (M05 `ToolError.code`, catalogued). The error's `message` is for
 * the agent (M05 section 2) and is never read here, for the same reason `DETAIL_OF` never reads an
 * engine's `message`.
 */
export interface ToolRow {
  toolId: string;
  state: "running" | "done" | "failed";
  path: string | null;
  errorCode: string | null;
}

export function toolRowOf(event: RunEvent): ToolRow | null {
  if (event.type !== "run.tool_call.started" && event.type !== "run.tool_call.completed") return null;
  const payload = event.payload as Record<string, unknown>;
  const toolId = typeof payload.tool_id === "string" && payload.tool_id !== "" ? payload.tool_id : null;
  if (toolId === null) return null;

  let path: string | null = null;
  const input = payload.input;
  if (toolId.startsWith("files.") && input !== null && typeof input === "object") {
    const raw = (input as Record<string, unknown>).path;
    if (typeof raw === "string" && raw !== "") path = raw.length > MAX_PATH_SHOWN ? `${raw.slice(0, MAX_PATH_SHOWN)}…` : raw;
  }

  if (event.type === "run.tool_call.started") return { toolId, state: "running", path, errorCode: null };
  const error = payload.error;
  if (error !== null && error !== undefined) {
    const code = typeof error === "object" ? (error as Record<string, unknown>).code : undefined;
    return { toolId, state: "failed", path, errorCode: typeof code === "string" && code !== "" ? code : null };
  }
  return { toolId, state: "done", path, errorCode: null };
}

/**
 * The `run.tool_call.started` events that a later `run.tool_call.completed` closes.
 *
 * Each started row in the timeline is a moment, not a live call: once the matching completed event
 * is in, that row must stop saying "Running", or a finished run reads as one still at work. A
 * completed event closes the oldest open start of the same tool (and the same ledger key, when
 * both carry one), in event order.
 */
export function closedToolStarts(events: readonly RunEvent[]): Set<string> {
  const open: { id: string; toolId: string; key: string | null }[] = [];
  const closed = new Set<string>();
  for (const event of events) {
    if (event.type !== "run.tool_call.started" && event.type !== "run.tool_call.completed") continue;
    const payload = event.payload as Record<string, unknown>;
    const toolId = typeof payload.tool_id === "string" ? payload.tool_id : null;
    if (toolId === null) continue;
    const key = typeof payload.ledger_key === "string" ? payload.ledger_key : null;
    if (event.type === "run.tool_call.started") {
      open.push({ id: event.id, toolId, key });
      continue;
    }
    const at = open.findIndex((s) => s.toolId === toolId && (key === null || s.key === null || s.key === key));
    if (at >= 0) {
      closed.add(open[at].id);
      open.splice(at, 1);
    }
  }
  return closed;
}

/**
 * An absolute `http:` or `https:` address, or nothing: the design system's one rule
 * (`ds/patterns/markdownShared`, also what an answer's links pass), re-exported for the run screens.
 *
 * A pull request's address is the forge's answer as the box reported it, so it is untrusted: a
 * `javascript:` or `data:` URL in an `href` would run in this origin, where the access token lives. A
 * relative address is refused too: it would resolve against this UI, not the forge.
 */
export { safeHttpUrl };

/** What the Answer panel says about a pull request: only what passed the checks above. */
export interface PullRequestLink {
  url: string;
  number: number | null;
  branch: string | null;
}

function pullRequestFrom(output: unknown): PullRequestLink | null {
  if (output === null || typeof output !== "object") return null;
  const data = (output as Record<string, unknown>).data;
  if (data === null || typeof data !== "object") return null;
  const pr = (data as Record<string, unknown>).pull_request;
  if (pr === null || typeof pr !== "object") return null;
  const fields = pr as Record<string, unknown>;
  const url = safeHttpUrl(fields.url);
  if (url === null) return null;
  const number = typeof fields.number === "number" && Number.isSafeInteger(fields.number) && fields.number > 0 ? fields.number : null;
  const branch = typeof fields.branch === "string" && fields.branch !== "" ? fields.branch : null;
  return { url, number, branch };
}

/**
 * The pull request a run opened, from the run's output (`data.pull_request`, S15) or, before the run
 * has an output, the latest `run.output.produced`.
 */
export function pullRequestOf(run: Run | undefined, events: RunEvent[]): PullRequestLink | null {
  // Only the latest output decides. An earlier output's pull request is not carried forward past a
  // later output that names none: the run's own output, once it has one, and otherwise the last
  // `run.output.produced`, with or without a pull request in it.
  if (run?.output !== null && run?.output !== undefined) return pullRequestFrom(run.output);
  const latest = [...events].reverse().find((event) => event.type === "run.output.produced");
  return latest ? pullRequestFrom(latest.payload) : null;
}

/** The longest error code a tool row shows as a reference. */
export const MAX_CODE_SHOWN = 64;

/**
 * A tool error code this build has no words for, reduced to something safe to quote: only
 * `[A-Za-z0-9._-]`, at most 64 characters, everything else dropped. `null` when nothing is left.
 */
export function quotableCode(code: string): string | null {
  const kept = code.replace(/[^A-Za-z0-9._-]/g, "").slice(0, MAX_CODE_SHOWN);
  return kept === "" ? null : kept;
}
