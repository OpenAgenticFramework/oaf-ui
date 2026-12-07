// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Waiting for a succeeded run's turns to reach its thread** (found by the S39 E2E).
 *
 * M09 marks a run `succeeded` and appends its question and answer afterwards, so a read of the
 * history right after the run ends can miss them. `useTurnsWait` reads the thread again until it
 * holds the run's answer, within a hard bound:
 *
 * - **The deadline holds against a hung request.** It is checked before each read and after each
 *   pause, and every read gets its own abort at the deadline, so a request that never answers
 *   cannot hold the wait open past `maxMs`.
 * - **A wait belongs to one conversation.** It is cancelled — its read aborted, its pending pause
 *   cleared — when the conversation on screen changes, when another wait starts, or when the screen
 *   goes. A cancelled wait stores nothing and reports `cancelled`, so its caller changes no state.
 */
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import type { ThreadMessage } from "../../api/runs";

/** How often the history is read again, and for how long at most. */
export type TurnsWait = { pollMs: number; maxMs: number };
export const TURNS_WAIT: TurnsWait = { pollMs: 500, maxMs: 30_000 };

/** How a wait ended: the answer is in, the bound ran out, or the wait was called off. */
export type TurnsOutcome = "landed" | "late" | "cancelled";

/** Whether `rows` hold the answer `runId` appended (M09 writes the question and the answer together). */
export const holdsAnswerOf = (rows: readonly ThreadMessage[] | undefined, runId: string) =>
  rows?.some((m) => m.run_id === runId && m.role === "assistant") ?? false;

/**
 * Put a wait's rows in the cache under `key`. An older read of the same history still in flight
 * would land after this write and put the rows without the turns back, so it is cancelled first and
 * the write comes last.
 */
export async function writeHistory(queryClient: QueryClient, key: QueryKey, rows: ThreadMessage[]): Promise<void> {
  await queryClient.cancelQueries({ queryKey: key });
  queryClient.setQueryData(key, rows);
}

/** `promise`, or a rejection as soon as `signal` aborts, whether or not the transport honours it. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    promise.then(resolve, reject);
  });
}

export function useTurnsWait({
  activeKey,
  read,
  store,
  bound,
}: {
  /** The conversation on screen; a wait for any other one is cancelled. */
  activeKey: string;
  read: (threadId: string, signal: AbortSignal) => Promise<ThreadMessage[]>;
  /** Where a read's rows go (the screen's cache), so what is on screen is what was read. */
  store: (threadId: string, rows: ThreadMessage[]) => void | Promise<void>;
  bound: TurnsWait;
}) {
  const current = useRef<{ key: string; cancel: () => void } | null>(null);
  const deps = useRef({ read, store, bound });
  useEffect(() => {
    deps.current = { read, store, bound };
  });

  const cancel = useCallback(() => {
    current.current?.cancel();
    current.current = null;
  }, []);
  useEffect(() => {
    if (current.current && current.current.key !== activeKey) cancel();
  }, [activeKey, cancel]);
  useEffect(() => cancel, [cancel]);

  const wait = useCallback(
    async (threadId: string, runId: string, threadKey: string): Promise<TurnsOutcome> => {
      cancel();
      const { read, store, bound } = deps.current;
      let cancelled = false;
      let controller: AbortController | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let wake: (() => void) | null = null;
      const self = {
        key: threadKey,
        cancel: () => {
          cancelled = true;
          controller?.abort();
          clearTimeout(timer);
          wake?.();
        },
      };
      current.current = self;
      const deadline = Date.now() + bound.maxMs;
      try {
        for (;;) {
          if (cancelled) return "cancelled";
          const left = deadline - Date.now();
          if (left <= 0) return "late";
          const reading = new AbortController();
          controller = reading;
          timer = setTimeout(() => reading.abort(), left);
          let rows: ThreadMessage[] | null = null;
          try {
            rows = await abortable(read(threadId, reading.signal), reading.signal);
          } catch {
            // A read that failed or was cut off at the deadline is not an answer either way.
          }
          clearTimeout(timer);
          controller = null;
          if (cancelled) return "cancelled";
          if (rows) {
            await store(threadId, rows);
            if (cancelled) return "cancelled";
            if (holdsAnswerOf(rows, runId)) return "landed";
          }
          const rest = deadline - Date.now();
          if (rest <= 0) return "late";
          await new Promise<void>((resolve) => {
            wake = resolve;
            timer = setTimeout(resolve, Math.min(bound.pollMs, rest));
          });
          wake = null;
        }
      } finally {
        if (current.current === self) current.current = null;
      }
    },
    [cancel],
  );

  return { wait, cancel };
}
