// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent run's step trace, read out of its events** (phase 3 Task 5f; M09 section 4's payloads,
 * M07's optional events), as plain functions a test can hold still.
 *
 * Every value here came from a box, so it is **untrusted**: it is rendered as text, never as markup,
 * and a free-text field the contract does not mean for a person (a tool error's `message`, an
 * engine's `message`) is never read. Model names reach the page only in the shape M09 admits for
 * them (`MODEL_NAME`), the same pattern `appendRunEvents` holds `run.llm_call.started` to.
 */
import { useEffect, useRef, useState } from "react";
import type { RunEvent } from "../../api/runs";

/** M09's pattern for a model name on `run.llm_call.started` (amended 2026-11-18, oaf-kernel#176). */
const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/;

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const modelName = (v: unknown): string | null => {
  const s = str(v);
  return s !== null && MODEL_NAME.test(s) ? s : null;
};
const payloadOf = (event: RunEvent) => event.payload as Record<string, unknown>;

/** Token counts as an engine reports them (M07 `Usage`), or `"unknown"` when it does not know them. */
export type Tokens = { input: number; output: number; cached: number } | "unknown";

/**
 * M07 `Usage` / `UNKNOWN_USAGE`: `{input_tokens?, output_tokens?, cached_tokens?}` or `"unknown"`.
 * A missing count is 0 within a known usage; anything else is not a usage at all (`null`).
 */
export function tokensOf(value: unknown): Tokens | null {
  if (value === "unknown") return "unknown";
  if (value === null || typeof value !== "object") return null;
  const u = value as Record<string, unknown>;
  const n = (k: string) => (typeof u[k] === "number" && Number.isSafeInteger(u[k]) && (u[k] as number) >= 0 ? (u[k] as number) : 0);
  return { input: n("input_tokens"), output: n("output_tokens"), cached: n("cached_tokens") };
}

/** Adds `b` to `a`; an unknown on either side makes the sum's knownness explicit to the caller. */
export function addTokens(a: { input: number; output: number; cached: number }, b: Tokens | null): void {
  if (b === null || b === "unknown") return;
  a.input += b.input;
  a.output += b.output;
  a.cached += b.cached;
}

/**
 * One model call. **`requested` is the model the agent asked for and `answered` the one that
 * answered** (design 6.4, ADR 0001 rule 7: no silent switch). A fallback is its own recorded call
 * whose `fallback_of` names the model it stood in for, so on such a call the agent asked for
 * `fallback_of` and `requested_model` answered.
 */
export interface LlmCall {
  kind: "llm";
  id: string;
  provider: string | null;
  requested: string | null;
  answered: string | null;
  latencyMs: number | null;
  tokens: Tokens | null;
}

export interface ToolCall {
  kind: "tool";
  id: string;
  toolId: string;
  /**
   * `stopped`: the call never completed because the run ended under it (its box stopped, it was
   * cancelled or timed out). It is not "Running" on a run that is over (oaf-ui#144, N2), and not
   * "Failed" either: the tool did not say it failed.
   */
  state: "running" | "done" | "failed" | "stopped";
  /** The call's input and output (*data* fields: absent on a summary-only run). */
  input: unknown;
  output: unknown;
  errorCode: string | null;
  /** The box marked this result as outside content (M05 `ToolResult.untrusted`). */
  untrusted: boolean;
  /** A knowledge search that used full text only (M06 `SearchResult.text_only`). */
  textOnly: boolean;
  /** The operation ledger key, which pairs a call's start with its completion when both carry it. */
  ledgerKey: string | null;
}

export interface ChildCall {
  kind: "child";
  id: string;
  childRunId: string;
  awaited: boolean;
  /** `run.child.resolved`'s outcome, once it arrived. */
  outcome: string | null;
}

export interface Approval {
  kind: "approval";
  id: string;
  pendingActionId: string;
  /** `open` until a later `run.pending_action.{approved,rejected,expired,cancelled}` for it. */
  status: "open" | "approved" | "rejected" | "expired" | "cancelled";
}

export interface UntrustedMark {
  kind: "untrusted";
  id: string;
  source: string | null;
}

export type TraceStep = LlmCall | ToolCall | ChildCall | Approval | UntrustedMark;

/** The events after which nothing in the run is still going: its box stopped or the run ended. */
const ENDED = new Set(["run.box.exited", "run.box.lost", "run.run.succeeded", "run.run.failed", "run.run.cancelled", "run.run.timed_out"]);

const ANSWERED = { "run.pending_action.approved": "approved", "run.pending_action.rejected": "rejected", "run.pending_action.expired": "expired", "run.pending_action.cancelled": "cancelled" } as const;

/**
 * The steps, in the order they happened. A tool call's `started` and `completed` are one row (the
 * completion replaces the start, matched by `ledger_key` or by the last open call of that tool);
 * a child's `resolved` and an approval's answer update the row they belong to.
 */
export function traceOf(events: readonly RunEvent[]): TraceStep[] {
  const steps: TraceStep[] = [];
  for (const event of events) {
    const p = payloadOf(event);
    switch (event.type) {
      case "run.llm_call.completed": {
        const fallbackOf = modelName(p.fallback_of);
        const requested = modelName(p.requested_model);
        steps.push({
          kind: "llm",
          id: event.id,
          provider: str(p.provider),
          requested: fallbackOf ?? requested,
          answered: requested,
          latencyMs: typeof p.latency_ms === "number" && Number.isFinite(p.latency_ms) && p.latency_ms >= 0 ? Math.round(p.latency_ms) : null,
          tokens: tokensOf(p.usage),
        });
        break;
      }
      case "run.tool_call.started":
      case "run.tool_call.completed": {
        const toolId = str(p.tool_id);
        if (toolId === null) break;
        const error = p.error;
        const code = error !== null && typeof error === "object" ? str((error as Record<string, unknown>).code) : null;
        const output = p.output;
        const row: ToolCall = {
          kind: "tool",
          id: event.id,
          toolId,
          state: event.type === "run.tool_call.started" ? "running" : error !== null && error !== undefined ? "failed" : "done",
          input: p.input,
          output,
          errorCode: code,
          untrusted: p.untrusted === true,
          textOnly: output !== null && typeof output === "object" && (output as Record<string, unknown>).text_only === true,
          ledgerKey: str(p.ledger_key),
        };
        if (event.type === "run.tool_call.completed") {
          const key = row.ledgerKey;
          const open = [...steps]
            .reverse()
            .find(
              (s): s is ToolCall =>
                s.kind === "tool" && s.state === "running" && s.toolId === toolId && (key === null || s.ledgerKey === null || s.ledgerKey === key),
            );
          if (open) {
            Object.assign(open, { ...row, id: open.id, input: row.input ?? open.input });
            break;
          }
        }
        steps.push(row);
        break;
      }
      case "run.child.started": {
        const childRunId = str(p.child_run_id);
        if (childRunId) steps.push({ kind: "child", id: event.id, childRunId, awaited: p.awaited === true, outcome: null });
        break;
      }
      case "run.child.resolved": {
        const childRunId = str(p.child_run_id);
        const row = steps.find((s): s is ChildCall => s.kind === "child" && s.childRunId === childRunId);
        if (row) row.outcome = str(p.outcome);
        break;
      }
      case "run.pending_action.created": {
        const id = str(p.pending_action_id);
        if (id) steps.push({ kind: "approval", id: event.id, pendingActionId: id, status: "open" });
        break;
      }
      case "run.pending_action.approved":
      case "run.pending_action.rejected":
      case "run.pending_action.expired":
      case "run.pending_action.cancelled": {
        const id = str(p.pending_action_id);
        const row = steps.find((s): s is Approval => s.kind === "approval" && s.pendingActionId === id);
        if (row) row.status = ANSWERED[event.type];
        break;
      }
      case "run.input.marked_untrusted":
        steps.push({ kind: "untrusted", id: event.id, source: str(p.source) });
        break;
    }
    if (ENDED.has(event.type)) for (const s of steps) if (s.kind === "tool" && s.state === "running") s.state = "stopped";
  }
  return steps;
}

/** The token usage the engine reported for this run (`run.engine.finished`), or null before it did. */
export function runTokensOf(events: readonly RunEvent[]): Tokens | null {
  const finished = [...events].reverse().find((e) => e.type === "run.engine.finished");
  return finished ? tokensOf(payloadOf(finished).usage) : null;
}

/**
 * This run's token usage and where it was read: the engine's own total (`run.engine.finished`), else
 * the sum of its model calls' (`run.llm_call.completed`'s `usage`) when the engine never finished, as
 * when its box stopped (oaf-ui#144, N3: "Not reported yet" under steps that showed their tokens).
 * `null` when neither said anything.
 */
export function usageOf(events: readonly RunEvent[]): { tokens: Tokens; from: "engine" | "calls" } | null {
  const engine = runTokensOf(events);
  if (engine !== null) return { tokens: engine, from: "engine" };
  const sum = { input: 0, output: 0, cached: 0 };
  let counted = 0;
  for (const event of events) {
    if (event.type !== "run.llm_call.completed") continue;
    const tokens = tokensOf(payloadOf(event).usage);
    if (tokens === null || tokens === "unknown") continue;
    addTokens(sum, tokens);
    counted += 1;
  }
  return counted > 0 ? { tokens: sum, from: "calls" } : null;
}

/** The engine and the model it started with (`run.engine.started`). */
export function engineOf(events: readonly RunEvent[]): { engine: string | null; version: string | null; model: string | null } | null {
  const started = events.find((e) => e.type === "run.engine.started");
  if (!started) return null;
  const p = payloadOf(started);
  return { engine: str(p.engine), version: str(p.engine_version), model: modelName(p.model) };
}

/** M07 `OPTIONAL_EVENTS`: what an engine sends only when its descriptor declares it. */
export const OPTIONAL_EVENTS = ["run.llm_call.completed", "run.tool_call.started", "run.tool_call.completed", "run.progress.reported"] as const;

/**
 * What the trace cannot show for this engine, from its descriptor's `optional_events` (design 6.6:
 * "the UI shows what it has and says plainly when an engine cannot show more"). `null` when the
 * descriptor is not known, which says nothing either way.
 */
export function missingTrace(optionalEvents: readonly string[] | null): { modelCalls: boolean; toolCalls: boolean } | null {
  if (optionalEvents === null) return null;
  const has = new Set(optionalEvents);
  return { modelCalls: !has.has("run.llm_call.completed"), toolCalls: !has.has("run.tool_call.completed") };
}

/** The limit that ended a run: the run's `limit_hit`, else the last `run.limit.reached` or timeout. */
export function limitOf(run: { limit_hit?: string | null; status: string }, events: readonly RunEvent[]): string | null {
  if (run.limit_hit) return run.limit_hit;
  const last = [...events].reverse().find((e) => e.type === "run.run.timed_out" || e.type === "run.limit.reached");
  return last ? str(payloadOf(last).limit) : null;
}

/**
 * The ids that appeared after the list was first drawn with steps in it: those are the news. The steps
 * already there when the page opened (or when the first ones arrived together) are not.
 */
export function useFreshIds(ids: readonly string[]): ReadonlySet<string> {
  const known = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const key = ids.join("\u0000");
  useEffect(() => {
    if (known.current === null) {
      if (ids.length > 0) known.current = new Set(ids);
      return;
    }
    const seen = known.current;
    const added = ids.filter((id) => !seen.has(id));
    if (added.length === 0) return;
    for (const id of added) seen.add(id);
    setFresh((prev) => new Set([...prev, ...added]));
    // `key` stands for `ids`: the effect runs when the list's ids change, not on every new array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return fresh;
}
