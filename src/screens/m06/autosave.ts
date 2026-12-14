// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Autosave on the agent page** (slice C3b; proposal v1 section 3.4, decision 3): no Save and no Done.
 *
 * - **What the person changed is kept as edits, not as a copy of the whole draft** (`Edits`: only the
 *   fields they touched). What the screen shows is the draft as last read with those edits on top
 *   (`withEdits`), so a fresh read (the lock taken, a viewer's poll, "Keep mine" after a conflict) never
 *   brings back a stale value of a field the person did not touch, and a save never sends one.
 * - **A save sends what the edits change and keeps what was typed meanwhile**: once a write answers,
 *   only the edits made after it was sent stay (`editsSince`); the rest are now the draft itself.
 * - **The state machine** (`useAutosave`): a change waits `delayMs` after the last keystroke (or is sent
 *   at once by `flush`: a field left, a section or tab changed, a message sent to the draft, the page
 *   closed), then one write at a time:
 *
 *   | from | event | to |
 *   |---|---|---|
 *   | idle / saved | a change | pending (timer) |
 *   | pending | the change is not valid | invalid (nothing sent until it is) |
 *   | pending | timer or flush, lock held | saving |
 *   | saving | 2xx | saved (or pending again, if typed meanwhile) |
 *   | saving | no answer / 5xx | offline: retried with a backoff and when the browser is back online |
 *   | saving | 412 `agent.stale_draft` | conflict: paused until "Keep mine" or "Use theirs" (`resume`) |
 *   | saving | `agent.lock_not_held` / `agent.locked` | lock_lost: paused; the edits are kept (the caller parks them) |
 *   | saving | `agent.confirmation_required` / `agent.change_needs_approval` | needs_confirmation |
 *   | saving | any other refusal | error: the next change, or Try again, sends again |
 *
 * The write itself (the PATCH, its `If-Match`, storing the answer) is the caller's (`write`), so this
 * module knows nothing of the API and is tested on its own.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiErrorBody } from "../../api/errors";
import type { DraftValues } from "./draft";

/** The fields this person changed, each with its new value. */
export type Edits = Partial<DraftValues>;

/** The draft as read, with the person's edits on top. */
export function withEdits(base: DraftValues, edits: Edits | null): DraftValues {
  return edits ? { ...base, ...edits } : base;
}

/**
 * The edits after `update` ran on what the screen shows: every field the update gave a new value
 * (compared by reference: a section that did not touch a field hands it back as it was) is an edit.
 */
export function nextEdits(base: DraftValues, edits: Edits | null, update: (values: DraftValues) => DraftValues): Edits {
  const shown = withEdits(base, edits);
  const next = update(shown);
  const out: Edits = { ...edits };
  for (const key of Object.keys(next) as (keyof DraftValues)[]) {
    if (next[key] !== shown[key]) (out as Record<string, unknown>)[key] = next[key];
  }
  return out;
}

/** The edits made after `sent` was written: the fields whose value is no longer the one sent. */
export function editsSince(edits: Edits, sent: Edits): Edits | null {
  const out: Edits = {};
  let any = false;
  for (const key of Object.keys(edits) as (keyof DraftValues)[]) {
    if (!(key in sent) || edits[key] !== sent[key]) {
      (out as Record<string, unknown>)[key] = edits[key];
      any = true;
    }
  }
  return any ? out : null;
}

/** How one write ended, as the caller read the answer. */
export type WriteOutcome =
  /** `more`: something typed while it was out is still to send. */
  | { kind: "saved"; more?: boolean }
  /** Nothing to send (the edits change nothing any more). */
  | { kind: "nothing" }
  /** No answer, or a server that could not take it now: try again later. */
  | { kind: "network"; error: ApiErrorBody }
  | { kind: "stale" }
  | { kind: "lock"; holder: string | null }
  | { kind: "confirm"; error: ApiErrorBody }
  | { kind: "refused"; error: ApiErrorBody };

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "offline"; attempt: number; error: ApiErrorBody }
  | { kind: "conflict" }
  | { kind: "lock_lost"; holder: string | null }
  | { kind: "invalid" }
  | { kind: "needs_confirmation"; error: ApiErrorBody }
  | { kind: "error"; error: ApiErrorBody };

/** The section 3.4 pause after the last keystroke. */
export const AUTOSAVE_MS = 800;
/** The longest wait between two tries while offline. */
const MAX_RETRY_MS = 30_000;

/** Codes a write is refused with when a person has to confirm the change first (section 3.4). */
export const CONFIRM_CODES = ["agent.confirmation_required", "agent.change_needs_approval"];
export const LOCK_CODES = ["agent.lock_not_held", "agent.locked"];

/** Statuses that hold autosave until the person decides (or the lock is back). */
const PAUSED: SaveStatus["kind"][] = ["conflict", "lock_lost"];

export interface Autosave {
  status: SaveStatus;
  /** Sends what is pending now (a field left, a tab changed, a message to the draft). Resolves once written or refused. */
  flush(): Promise<void>;
  /** Picks up again after a conflict was settled or the lock came back. */
  resume(): void;
  /** Whether something typed is not on the server yet: the page warns before it is left. */
  unsaved: boolean;
}

export function useAutosave({
  enabled,
  holding,
  changed,
  valid,
  revision,
  write,
  delayMs = AUTOSAVE_MS,
}: {
  /** False in the builder, which keeps its Save button. */
  enabled: boolean;
  /** This person holds the edit lock: nothing is written before (the first change takes it). */
  holding: boolean;
  /** The edits change the draft. */
  changed: boolean;
  /** Every field passes its own check, so the draft may be written. */
  valid: boolean;
  /** Moves with every edit, so the pause restarts with each keystroke. */
  revision: unknown;
  write(): Promise<WriteOutcome>;
  delayMs?: number;
}): Autosave {
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void> | null>(null);
  const attempt = useRef(0);
  /** Something was written since the page opened: an undone change then reads "saved", not "idle". */
  const savedOnce = useRef(false);
  /** The edit a refusal answered: the same edit is not sent again by itself, the next one is. */
  const refusedAt = useRef<unknown>(undefined);
  const statusRef = useRef(status);
  /** `run` itself, for its own retry while offline. */
  const again = useRef<() => Promise<void>>(() => Promise.resolve());
  const latest = useRef({ write, changed, valid, holding, enabled, revision });
  useEffect(() => {
    latest.current = { write, changed, valid, holding, enabled, revision };
  });

  const set = useCallback((next: SaveStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const run = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    // One write at a time: what was typed while it was out goes once it answers (the effect below
    // sees the status leave "saving" and starts the pause again).
    if (inFlight.current) return inFlight.current;
    const now = latest.current;
    if (!now.enabled || !now.holding || !now.changed || !now.valid || PAUSED.includes(statusRef.current.kind)) return Promise.resolve();
    set({ kind: "saving" });
    const done = (async () => {
      const outcome = await now.write().catch(
        (): WriteOutcome => ({ kind: "network", error: { error: { code: "ui.network_unreachable", message: "", message_key: "ui.network_unreachable", details: {}, request_id: "" } } }),
      );
      inFlight.current = null;
      switch (outcome.kind) {
        case "saved":
        case "nothing":
          attempt.current = 0;
          savedOnce.current = true;
          set(outcome.kind === "saved" && outcome.more ? { kind: "pending" } : { kind: "saved", at: Date.now() });
          return;
        case "network": {
          attempt.current += 1;
          set({ kind: "offline", attempt: attempt.current, error: outcome.error });
          timer.current = setTimeout(() => void again.current(), Math.min(1000 * 2 ** (attempt.current - 1), MAX_RETRY_MS));
          return;
        }
        case "stale":
          set({ kind: "conflict" });
          return;
        case "lock":
          set({ kind: "lock_lost", holder: outcome.holder });
          return;
        case "confirm":
          refusedAt.current = now.revision;
          set({ kind: "needs_confirmation", error: outcome.error });
          return;
        case "refused":
          refusedAt.current = now.revision;
          set({ kind: "error", error: outcome.error });
          return;
      }
    })();
    inFlight.current = done;
    return done;
  }, [set]);

  useEffect(() => {
    again.current = run;
  }, [run]);

  // Each edit (and the lock arriving, and a write answering) decides what comes next.
  const kind = status.kind;
  useEffect(() => {
    if (!enabled || kind === "saving" || PAUSED.includes(kind)) return;
    if (!changed) {
      clearTimeout(timer.current);
      if (kind !== "idle" && kind !== "saved") set(savedOnce.current ? { kind: "saved", at: Date.now() } : { kind: "idle" });
      return;
    }
    if (!valid) {
      clearTimeout(timer.current);
      if (kind !== "invalid") set({ kind: "invalid" });
      return;
    }
    // Offline keeps its own retry; a refusal waits for the next edit (or Try again, `flush`).
    if (kind === "offline") return;
    if ((kind === "error" || kind === "needs_confirmation") && revision === refusedAt.current) return;
    if (kind !== "pending") set({ kind: "pending" });
    if (!holding) return; // the first change is taking the lock; this runs again once it is held
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), delayMs);
  }, [enabled, kind, changed, valid, holding, revision, delayMs, run, set]);

  // Back online: the waiting write goes now rather than at its next try.
  useEffect(() => {
    if (!enabled) return;
    const online = () => {
      if (statusRef.current.kind === "offline") void run();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [enabled, run]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const resume = useCallback(() => {
    attempt.current = 0;
    // From here the effect above sees the edits again and sends them after the usual pause.
    set(savedOnce.current ? { kind: "saved", at: Date.now() } : { kind: "idle" });
  }, [set]);

  const unsaved = enabled && changed;
  // Leaving the page with something not written: the browser asks first (section 3.4).
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers show the dialog only when a value is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  return { status, flush: run, resume, unsaved };
}
