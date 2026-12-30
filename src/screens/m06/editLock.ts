// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The edit lock as the profile holds it** (M06 *Edit lock*, P3S-9, ADR 0008 point 3; the state
 * diagram in docs/SPEC.md section 3).
 *
 * - **Opening a draft takes nothing** (oaf-ui#112). It opens read-only, following saves, and the lock
 *   is taken only when the person chooses **Edit** (`edit`). Looking at a draft must not lock out the
 *   assistant: its own `agents.lock` fails while somebody else holds the draft, so a builder that took
 *   the lock on open stalled every assistant edit while the person only watched.
 * - While held it is **renewed every 30 s**, and **released** when the person chooses **Done**
 *   (`release`) or closes the profile. The lease is 120 s, so a tab that closes without releasing
 *   frees the draft by itself.
 * - Somebody else's lock makes the profile **read-only**: the holder is named, and the draft is
 *   re-read with `If-None-Match` every 2–3 s, so their saves appear as they make them.
 * - **The ETag is the draft revision and the robot** (`"<revision>-<robot>"`, oaf-api#209; passed back as
 *   it came, never parsed here), so a lock that is freed or taken without a save answers 304 like any
 *   other quiet poll, and a robot change alone (which keeps the revision) is read in full. When the lease it last saw has run out, the viewer therefore reads
 *   the agent in full, which brings either the renewed lease or no lock at all.
 * - **A read-only view never takes the draft by itself.** When the lock is free (released, or its
 *   lease ran out) the view says so and offers **Edit**; the person decides (`edit`).
 * - A lock acquired for a profile that has already closed (the answer arrived after the unmount) is
 *   released as soon as it arrives, so a quick Edit-and-leave does not hold the draft for 120 s.
 * - A renewal answered `agent.lock_not_held` (an admin took over, or the lease ran out during a
 *   network drop) moves the holder to read-only, and so does a save refused for the same reason.
 * - **A published agent has a draft too**, the draft of its next version (OpenAgenticFramework#597),
 *   locked and edited the same way while the live version keeps serving.
 *
 * `takeOver` is `takeOverAgentLock` (a tenant admin, audited). Whether to offer it is the caller's
 * decision from `listRoles`; the service decides the call either way.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import type { Agent } from "./agents";

export type Lock = components["schemas"]["Lock"];

/** P3S-9: the holder renews every 30 s. */
export const LOCK_RENEW_MS = 30_000;
/** ADR 0008 point 3: the viewer re-reads every 2–3 s. */
export const VIEWER_POLL_MS = 2_500;

export type LockState =
  /** Kept for callers that still name it: since #597 every agent has a draft to lock. */
  | { kind: "none" }
  | { kind: "opening" }
  | { kind: "editing"; lock: Lock }
  /**
   * `holder` is the user id that holds it, or `null` when the service did not say. `free` is true
   * once nobody holds it any more: the view then offers Edit rather than naming a holder.
   * `viewing` marks the state a draft opens in, before this person has edited it.
   */
  | { kind: "read_only"; holder: string | null; error: ApiErrorBody | null; free?: boolean; viewing?: boolean };

export interface EditLock {
  state: LockState;
  /** A write was refused for the lock (`agent.locked`, `agent.lock_not_held`): go read-only. */
  lost(holder: string | null): void;
  /** Takes a free draft's lock, when the person chooses Edit. True when it is now held. */
  edit(): Promise<boolean>;
  /** Gives the lock back, when the person chooses Done: the view goes read-only and stays current. */
  release(): void;
  takeOver(): Promise<void>;
  takeOverError: ApiErrorBody | null;
}

const holderOf = (error: ApiErrorBody): string | null => {
  const holder = error.error.details?.holder;
  return typeof holder === "string" ? holder : null;
};

/**
 * `etag` is the draft revision on screen (the viewer's `If-None-Match`); `store` is how a newer
 * answer reaches the screen, with the tag it came with.
 */
export function useEditLock(
  agentId: string,
  agent: Agent | undefined,
  opts: {
    etag: string | null;
    store(agent: Agent, etag: string | null): void;
    renewMs?: number;
    pollMs?: number;
    /**
     * Writes what is still pending before the lock is given back (autosave, slice C3b): the release
     * waits for it, so leaving the page right after typing does not lose the last change to a
     * `agent.lock_not_held` refusal.
     */
    beforeRelease?: () => Promise<void>;
  },
): EditLock {
  const client = useApi();
  const me = useMe().user_id;
  const { store } = opts;
  const renewMs = opts.renewMs ?? LOCK_RENEW_MS;
  const pollMs = opts.pollMs ?? VIEWER_POLL_MS;
  const isDraft = agent?.state === "draft";
  const loaded = agent !== undefined;
  // The lock's own state. It starts again whenever the agent is published or stopped: either is a
  // fresh open of the draft (a published agent's is its next version's, #597).
  const [raw, setState] = useState<LockState | null>(null);
  const [wasDraft, setWasDraft] = useState(isDraft);
  if (wasDraft !== isDraft) {
    setWasDraft(isDraft);
    setState(null);
  }
  // A draft opens viewed: held by somebody (named) or free, and never taken here. Fixed once, as it
  // was when it opened; the viewer's poll moves it on from there.
  const opened = raw ?? openedState(agent?.lock ?? null, me);
  if (loaded && raw === null) setState(opened);
  const state: LockState = !loaded ? { kind: "opening" } : opened;
  const [takeOverError, setTakeOverError] = useState<ApiErrorBody | null>(null);
  const etagRef = useRef<string | null>(opts.etag);
  const beforeRelease = useRef(opts.beforeRelease);
  useEffect(() => {
    beforeRelease.current = opts.beforeRelease;
  });
  // The lock as last seen, for "try again when its lease ends".
  const seenLock = useRef<Lock | null>(null);
  // A lock lost without a holder named (a renewal refused `agent.lock_not_held`) is read in full
  // on the next poll: the holder changed without a save, so a conditional read would answer 304.
  const readInFull = useRef(false);
  const lockSeen = agent?.lock ?? null;
  useEffect(() => {
    etagRef.current = opts.etag;
    seenLock.current = lockSeen;
  }, [opts.etag, lockSeen]);

  // Which acquire is the latest. A late answer to an earlier one, from a profile that has since
  // closed, releases what it got only when no later acquire was started (a remount starts one).
  const acquireSeq = useRef(0);
  const acquire = useCallback(
    async (aborted: () => boolean): Promise<Lock | null> => {
      const seq = ++acquireSeq.current;
      const { data, error } = await client.POST("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agentId } } });
      if (aborted()) {
        if (data && seq === acquireSeq.current)
          void client.DELETE("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agentId } } }).catch(() => undefined);
        return null;
      }
      if (data) return data;
      const body = asErrorBody(error);
      // Somebody took it first: name them.
      setState({ kind: "read_only", holder: holderOf(body), error: body.error.code === "agent.locked" ? null : body, free: false });
      readInFull.current = true;
      return null;
    },
    [client, agentId],
  );

  // Whether the profile is still open: an Edit answered after it closed releases what it got.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const editing = state.kind === "editing";
  // While editing: renew every 30 s; release on close (unmount, or the agent stops being a draft).
  useEffect(() => {
    if (!editing) return;
    // A renewal still out when the lock is given back must not bring the editing state back.
    let live = true;
    const timer = setInterval(() => {
      void (async () => {
        // No answer at all (offline, slice C3b) is a blip too: the lease outlasts it, and autosave
        // says the page is offline.
        const answer = await client.PUT("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agentId } } }).catch(() => null);
        if (!answer || !live) return;
        const { data, error } = answer;
        // Only a lock still held is refreshed: one given back meanwhile (in the same batch as this
        // answer) stays given back.
        if (data) setState((s) => (s?.kind === "editing" ? { kind: "editing", lock: data } : s));
        else {
          const body = asErrorBody(error);
          // A network blip is not a lost lock: the next renewal is well inside the 120 s lease.
          if (body.error.code === "agent.lock_not_held" || body.error.code === "agent.locked") {
            readInFull.current = true;
            setState({ kind: "read_only", holder: holderOf(body), error: null });
          }
        }
      })();
    }, renewMs);
    return () => {
      live = false;
      clearInterval(timer);
      const pending = beforeRelease.current?.() ?? Promise.resolve();
      void pending
        .catch(() => undefined)
        .then(() => client.DELETE("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agentId } } }))
        .catch(() => undefined);
    };
  }, [editing, client, agentId, renewMs]);

  const readOnly = state.kind === "read_only";
  // While read-only: re-read the draft with If-None-Match every 2–3 s.
  useEffect(() => {
    if (!readOnly) return;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      void (async () => {
        try {
          const expiry = seenLock.current ? Date.parse(seenLock.current.expires_at) : null;
          // The lease it last showed has run out: it was renewed behind a 304, or it is free. Only a
          // full read tells which.
          const expired = expiry !== null && expiry <= Date.now();
          const tag = readInFull.current || expired ? null : etagRef.current;
          readInFull.current = false;
          const { data, response } = await client.GET("/v1/agents/{agent_id}", {
            params: { path: { agent_id: agentId }, header: tag ? { "if-none-match": tag } : undefined },
          });
          if (response.status === 304 || !data) return;
          store(data, response.headers.get("etag"));
          seenLock.current = data.lock ?? null;
          const held = heldByOther(data.lock ?? null, me);
          // Held: name the holder. Free: say so and let the person choose Edit; never take it unasked.
          setState((s) =>
            s?.kind === "read_only" ? { ...s, holder: held ? held.holder : s.holder, free: held === null, viewing: held === null && s.viewing } : s,
          );
        } catch {
          // No answer (offline): the next poll asks again.
        } finally {
          busy = false;
        }
      })();
    }, pollMs);
    return () => clearInterval(timer);
  }, [readOnly, client, agentId, pollMs, store, me]);

  const lost = useCallback((holder: string | null) => {
    readInFull.current = true;
    setState({ kind: "read_only", holder, error: null });
  }, []);

  const edit = useCallback(async (): Promise<boolean> => {
    const data = await acquire(() => !mounted.current);
    if (!data) return false;
    // The draft may have moved while it was viewed: read it fresh before editing it.
    const fresh = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
    // Closed while that read was out: give back what was just taken rather than hold it 120 s.
    if (!mounted.current) {
      void client.DELETE("/v1/agents/{agent_id}/lock", { params: { path: { agent_id: agentId } } }).catch(() => undefined);
      return false;
    }
    if (fresh.data) store(fresh.data, fresh.response.headers.get("etag"));
    setState({ kind: "editing", lock: data });
    return true;
  }, [acquire, client, agentId, store]);

  // Leaving editing releases the lock (the renewal effect's cleanup sends the DELETE).
  const release = useCallback(() => {
    setState({ kind: "read_only", holder: null, error: null, free: true, viewing: true });
  }, []);

  const takeOver = useCallback(async () => {
    setTakeOverError(null);
    const { data, error } = await client.POST("/v1/agents/{agent_id}/lock/takeover", { params: { path: { agent_id: agentId } } });
    if (!data) {
      setTakeOverError(asErrorBody(error));
      return;
    }
    // The draft may have moved while it was read-only: read it fresh before editing it.
    const fresh = await client.GET("/v1/agents/{agent_id}", { params: { path: { agent_id: agentId } } });
    if (fresh.data) store(fresh.data, fresh.response.headers.get("etag"));
    setState({ kind: "editing", lock: data });
  }, [client, agentId, store]);

  return { state, lost, edit, release, takeOver, takeOverError };
}

/**
 * An unexpired lock somebody else holds. One held under this person's own id (a draft they just
 * created or copied, another tab, the assistant acting for them) is not named as somebody else's:
 * Edit is offered, and the service decides whether it is theirs to take.
 */
function heldByOther(lock: Lock | null, me: string): Lock | null {
  return lock && lock.holder !== me && Date.parse(lock.expires_at) > Date.now() ? lock : null;
}

/**
 * The state a draft opens in: read-only, naming whoever else holds an unexpired lock, or free.
 * Nothing is taken on open (oaf-ui#112).
 */
function openedState(lock: Lock | null, me: string): LockState {
  const held = heldByOther(lock, me);
  return { kind: "read_only", holder: held ? held.holder : null, error: null, free: held === null, viewing: held === null };
}
