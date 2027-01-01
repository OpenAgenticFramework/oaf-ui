// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow edit lock** (M08 section 3's lock operations, P3S-9, ADR 0008 point 3), held as the
 * agent profile holds M06's (`src/screens/m06/editLock.ts`, oaf-ui#90), over the workflow paths:
 *
 * - A draft is **acquired on open**, **renewed every 30 s**, and **released on close**. The lease is
 *   120 s, so a tab that closes without releasing frees the draft by itself.
 * - Somebody else's lock makes the editor **read-only**: the holder is named, and the workflow is
 *   re-read with `If-None-Match` every 2–3 s, so their saves appear as they make them.
 * - **The ETag covers the revision and the lock** (`"<revision>-<lock>"`, oaf-api#490), so the poll
 *   sends back the tag it was last given and a lock that changes hands, renews or lapses answers 200
 *   like a save does. Unlike M06's, no lease arithmetic is needed to notice a freed lock.
 * - **A read-only view never takes the draft by itself.** A freed lock is offered as **Edit**.
 * - A lock that arrives after the editor closed is released at once.
 * - A renewal or a save answered `workflow.lock_not_held` or `workflow.locked` (an admin took over,
 *   or the lease ran out during a network drop) moves the holder to read-only. **A renewal answer that
 *   arrives after that never reopens editing**: each edit session has a generation, a loss ends it,
 *   and an answer from an ended generation is dropped.
 * - **A published workflow has a draft too**, the draft of its next version (OpenAgenticFramework#597).
 *   It is not acquired on open: the live version keeps serving, and the person chooses **Edit next
 *   version** (`edit`) to change it. Somebody else's lock on it is named as on a draft.
 *
 * - **A release goes before the next acquire** (oaf-ui#153). Leaving one editor for another (the builder's
 *   "Edit by hand" opens the page's Edit tab) releases the lock in the first one's cleanup and takes it in the
 *   second one's effect. Every take waits for a release of the same workflow that is still on its way, so the
 *   release can never land after the take and leave the new editor without the lock it was given.
 *
 * - **Publish outside Edit takes the lock for itself** (oaf-ui#173): a published workflow's next version can be
 *   published from Run, Runs or Versions while nobody holds its lock. `edit` takes it (and says whether it did,
 *   so a lock somebody else got first opens nothing), and `release` gives it back when the publish step is
 *   cancelled. A publish gives it back by itself (the live version moves on, below).
 *
 * Whether to offer `takeOver` (`takeOverWorkflowLock`, a tenant admin, audited) is the caller's
 * decision from `listRoles`; the service decides the call either way.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import type { Workflow } from "./workflows";

export type Lock = components["schemas"]["Lock"];

/** P3S-9: the holder renews every 30 s. */
export const LOCK_RENEW_MS = 30_000;
/** ADR 0008 point 3: the viewer re-reads every 2–3 s. */
export const VIEWER_POLL_MS = 2_500;

export type LockState =
  | { kind: "none" }
  | { kind: "opening" }
  | { kind: "editing"; lock: Lock }
  /** `holder`: who holds it, `null` when the service did not say. `free`: nobody holds it now. */
  | { kind: "read_only"; holder: string | null; error: ApiErrorBody | null; free?: boolean };

export interface WorkflowEditLock {
  state: LockState;
  /** Bumped each time this person starts holding the lock: a new edit session, read fresh. */
  session: number;
  /** The lock is no longer this person's: `free` when the service said nobody holds it (it lapsed), else the holder. */
  lost(holder: string | null, free?: boolean): void;
  /** Takes the lock; `true` once this person holds it, `false` when it was refused (somebody else got it first). */
  edit(): Promise<boolean>;
  /**
   * Gives back a published workflow's lock this person holds (the publish step taken outside Edit, cancelled):
   * the page goes back to viewing, and leaving editing releases the lock. Nothing for a draft or without the lock.
   */
  release(): void;
  takeOver(): Promise<void>;
  takeOverError: ApiErrorBody | null;
}

export const LOCK_CODES = new Set(["workflow.lock_not_held", "workflow.locked"]);

type Client = ReturnType<typeof useApi>;

/** Releases still on their way, by workflow: a take of the same workflow waits for them (oaf-ui#153). */
const releasing = new Map<string, Promise<unknown>>();

function releaseLock(client: Client, workflowId: string): void {
  const before = releasing.get(workflowId) ?? Promise.resolve();
  const done: Promise<unknown> = before.then(() =>
    client.DELETE("/v1/workflows/{workflow_id}/lock", { params: { path: { workflow_id: workflowId } } }).catch(() => undefined),
  );
  releasing.set(workflowId, done);
  void done.finally(() => {
    if (releasing.get(workflowId) === done) releasing.delete(workflowId);
  });
}

/** How long a take waits for a release that does not answer: past it, the take goes ahead as before. */
const RELEASE_WAIT_MS = 5_000;

/** Resolves once no release of `workflowId` is on its way, or after `RELEASE_WAIT_MS` at most. */
async function released(workflowId: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, RELEASE_WAIT_MS)));
  const settled = (async () => {
    let pending = releasing.get(workflowId);
    while (pending) {
      await pending;
      const next = releasing.get(workflowId);
      pending = next === pending ? undefined : next;
    }
  })();
  await Promise.race([settled, late]);
  clearTimeout(timer);
}

export const holderOf = (error: ApiErrorBody): string | null => {
  const holder = error.error.details?.holder;
  return typeof holder === "string" ? holder : null;
};

export function useWorkflowEditLock(
  workflowId: string,
  workflow: Workflow | undefined,
  opts: { etag: string | null; store(workflow: Workflow, etag: string | null): void; renewMs?: number; pollMs?: number; canEdit: boolean },
): WorkflowEditLock {
  const client = useApi();
  const me = useMe().user_id;
  const { store, canEdit } = opts;
  const renewMs = opts.renewMs ?? LOCK_RENEW_MS;
  const pollMs = opts.pollMs ?? VIEWER_POLL_MS;
  const isDraft = workflow?.state === "draft";
  const published = workflow?.state === "published";
  const loaded = workflow !== undefined;
  const path = { params: { path: { workflow_id: workflowId } } };

  const [raw, setState] = useState<LockState | null>(null);
  const [session, setSession] = useState(0);
  const [wasDraft, setWasDraft] = useState(isDraft);
  if (wasDraft !== isDraft) {
    setWasDraft(isDraft);
    setState(null);
  }
  // A publish ends the edit (OpenAgenticFramework#656): the next version is now the live one, so the
  // page goes back to viewing it and the lock is released (the editing effect's cleanup), rather than
  // keep saying "You're editing the next version" over what was just published.
  const liveVersion = workflow?.published_version ?? null;
  const [seenLive, setSeenLive] = useState(liveVersion);
  if (seenLive !== liveVersion) {
    setSeenLive(liveVersion);
    // Leaving editing ends the session: the renewal effect stops and its cleanup releases the lock.
    if (seenLive !== null && liveVersion !== null && raw?.kind === "editing") setState(null);
  }
  // A person whose role cannot edit never asks for the lock: they get the read-only view that
  // follows whoever is editing (the service would refuse the acquire with `auth.forbidden`).
  // A published workflow opens viewed: its next version's draft is taken only on Edit (#597). A lock
  // under this person's own id (another tab) is not named as somebody else's: Edit is offered.
  const heldNow = heldByOther(workflow?.lock ?? null, me);
  const state: LockState = !loaded
    ? { kind: "opening" }
    : (raw ??
      (published
        ? { kind: "read_only", holder: heldNow?.holder ?? null, error: null, free: heldNow === null }
        : canEdit
          ? { kind: "opening" }
          : { kind: "read_only", holder: workflow?.lock?.holder ?? null, error: null, free: false }));
  const [takeOverError, setTakeOverError] = useState<ApiErrorBody | null>(null);
  const etagRef = useRef<string | null>(opts.etag);
  // After a lost lock the next poll reads in full: the screen may hold a draft this person changed.
  const readInFull = useRef(false);
  useEffect(() => {
    etagRef.current = opts.etag;
  }, [opts.etag]);

  // The edit session a renewal belongs to. Starting a session and losing the lock both move it on,
  // synchronously, so an answer sent under an earlier one is recognised as late and dropped.
  const generation = useRef(0);
  const editing = (lock: Lock) => {
    generation.current += 1;
    setState({ kind: "editing", lock });
    setSession((n) => n + 1);
  };

  const acquireSeq = useRef(0);
  const acquire = useCallback(
    (aborted: () => boolean): Promise<void> => {
      const seq = ++acquireSeq.current;
      const at = { params: { path: { workflow_id: workflowId } } };
      return released(workflowId).then(async () => {
        if (aborted()) return;
        const { data, error } = await client.POST("/v1/workflows/{workflow_id}/lock", at);
        if (aborted()) {
          if (data && seq === acquireSeq.current) releaseLock(client, workflowId);
          return;
        }
        if (data) {
          editing(data);
          return;
        }
        const body = asErrorBody(error);
        setState({ kind: "read_only", holder: holderOf(body), error: body.error.code === "workflow.locked" ? null : body });
      });
    },
    [client, workflowId],
  );

  useEffect(() => {
    if (!loaded || !isDraft || !canEdit) return;
    let aborted = false;
    void acquire(() => aborted);
    return () => {
      aborted = true;
    };
  }, [loaded, isDraft, canEdit, acquire]);

  const isEditing = state.kind === "editing";
  useEffect(() => {
    if (!isEditing) return;
    let live = true;
    const at = { params: { path: { workflow_id: workflowId } } };
    const timer = setInterval(() => {
      const sentIn = generation.current;
      void (async () => {
        const { data, error } = await client.PUT("/v1/workflows/{workflow_id}/lock", at);
        // Late: the lock was lost (or this editor closed) while the renewal was on its way.
        if (!live || sentIn !== generation.current) return;
        if (data) setState((s) => (s?.kind === "editing" ? { kind: "editing", lock: data } : s));
        else {
          const body = asErrorBody(error);
          // A network blip is not a lost lock: the next renewal is well inside the 120 s lease.
          if (LOCK_CODES.has(body.error.code)) {
            generation.current += 1;
            readInFull.current = true;
            setState({ kind: "read_only", holder: holderOf(body), error: null });
          }
        }
      })();
    }, renewMs);
    return () => {
      live = false;
      clearInterval(timer);
      releaseLock(client, workflowId);
    };
  }, [isEditing, client, workflowId, renewMs]);

  const readOnly = state.kind === "read_only";
  useEffect(() => {
    if (!readOnly) return;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      void (async () => {
        try {
          const tag = readInFull.current ? null : etagRef.current;
          readInFull.current = false;
          const { data, response } = await client.GET("/v1/workflows/{workflow_id}", {
            params: { path: { workflow_id: workflowId }, header: tag ? { "if-none-match": tag } : undefined },
          });
          if (response.status === 304 || !data) return;
          store(data, response.headers.get("etag"));
          const held = data.lock && Date.parse(data.lock.expires_at) > Date.now() ? data.lock : null;
          setState((s) => {
            const current = s ?? { kind: "read_only" as const, holder: null, error: null };
            return current.kind === "read_only" ? { ...current, holder: held ? held.holder : current.holder, free: held === null } : s;
          });
        } finally {
          busy = false;
        }
      })();
    }, pollMs);
    return () => clearInterval(timer);
  }, [readOnly, client, workflowId, pollMs, store]);

  const lost = useCallback((holder: string | null, free?: boolean) => {
    generation.current += 1;
    readInFull.current = true;
    setState({ kind: "read_only", holder, error: null, ...(free === undefined ? {} : { free }) });
  }, []);

  const edit = useCallback(async () => {
    await released(workflowId);
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/lock", path);
    if (!data) {
      const body = asErrorBody(error);
      setState({ kind: "read_only", holder: holderOf(body), error: body.error.code === "workflow.locked" ? null : body, free: false });
      readInFull.current = true;
      return false;
    }
    editing(data);
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, workflowId]);

  // Leaving editing ends the session: the renewal effect stops and its cleanup releases the lock, as a publish does.
  const release = useCallback(() => {
    if (!published) return;
    generation.current += 1;
    setState((s) => (s?.kind === "editing" ? null : s));
  }, [published]);

  const takeOver = useCallback(async () => {
    setTakeOverError(null);
    await released(workflowId);
    const { data, error } = await client.POST("/v1/workflows/{workflow_id}/lock/takeover", path);
    if (!data) {
      setTakeOverError(asErrorBody(error));
      return;
    }
    editing(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, workflowId]);

  return { state, session, lost, edit, release, takeOver, takeOverError };
}

/** An unexpired lock somebody other than `me` holds, else `null`. */
function heldByOther(lock: Lock | null, me: string): Lock | null {
  return lock && lock.holder !== me && Date.parse(lock.expires_at) > Date.now() ? lock : null;
}
