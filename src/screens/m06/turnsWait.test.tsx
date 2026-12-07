// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ThreadMessage } from "../../api/runs";
import { useTurnsWait, writeHistory, type TurnsOutcome } from "./turnsWait";

const OLD: ThreadMessage[] = [
  { seq: 1, role: "user", text: "Earlier", parts: [{ type: "text", text: "Earlier" }], run_id: "run_0", created_at: "2026-11-13T00:00:00Z" },
  { seq: 2, role: "assistant", text: "Earlier answer", parts: [{ type: "text", text: "Earlier answer" }], run_id: "run_0", created_at: "2026-11-13T00:00:00Z" },
];

const pause = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

test("a wait is called off when the conversation on screen changes: no more reads, nothing stored", async () => {
  const reads: string[] = [];
  const stored: string[] = [];
  const read = async (threadId: string) => {
    reads.push(threadId);
    return OLD; // the run's turns never land in the old thread
  };
  const { result, rerender } = renderHook(
    ({ activeKey }) => useTurnsWait({ activeKey, read, store: (id) => void stored.push(id), bound: { pollMs: 5, maxMs: 5_000 } }),
    { initialProps: { activeKey: "key-a" } },
  );
  let outcome: TurnsOutcome | null = null;
  void result.current.wait("thr_a", "run_1", "key-a").then((o) => (outcome = o));
  await pause(30);
  expect(reads.length).toBeGreaterThan(1);

  rerender({ activeKey: "key-b" });
  await pause(0);
  expect(outcome).toBe("cancelled");
  const readsAtSwitch = reads.length;
  const storedAtSwitch = stored.length;
  await pause(50);
  expect(reads).toHaveLength(readsAtSwitch);
  expect(stored).toHaveLength(storedAtSwitch);
});

test("a read that never answers cannot hold the wait open past the bound", async () => {
  const signals: AbortSignal[] = [];
  const read = (_threadId: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<ThreadMessage[]>(() => {}); // hangs, and ignores the abort
  };
  const { result } = renderHook(() => useTurnsWait({ activeKey: "key-a", read, store: () => {}, bound: { pollMs: 5, maxMs: 60 } }));
  const started = Date.now();
  let outcome: TurnsOutcome | null = null;
  void result.current.wait("thr_a", "run_1", "key-a").then((o) => (outcome = o));
  await pause(200);
  expect(outcome).toBe("late");
  // One read, cut off at the deadline rather than left running.
  expect(signals).toHaveLength(1);
  expect(signals[0].aborted).toBe(true);
  expect(Date.now() - started).toBeLessThan(1_000);
});

test("a new wait calls off the one before it", async () => {
  const read = async () => OLD;
  const { result } = renderHook(() => useTurnsWait({ activeKey: "key-a", read, store: () => {}, bound: { pollMs: 5, maxMs: 5_000 } }));
  let first: TurnsOutcome | null = null;
  void result.current.wait("thr_a", "run_1", "key-a").then((o) => (first = o));
  await pause(20);
  void result.current.wait("thr_a", "run_2", "key-a");
  await pause(0);
  expect(first).toBe("cancelled");
  act(() => result.current.cancel());
});

test("an older history read still in flight cannot overwrite the rows the wait wrote", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const key = ["thread-messages", "thr_a"];
  const NEW: ThreadMessage[] = [...OLD, { seq: 3, role: "assistant", text: "New answer", parts: [{ type: "text", text: "New answer" }], run_id: "run_1", created_at: "2026-11-13T00:00:01Z" }];
  let answerOld: (rows: ThreadMessage[]) => void = () => {};
  // The screen's own read, started before the turns landed, answers late with the old rows.
  void client.fetchQuery({ queryKey: key, queryFn: () => new Promise<ThreadMessage[]>((resolve) => (answerOld = resolve)) }).catch(() => undefined);
  await writeHistory(client, key, NEW);
  answerOld(OLD);
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(client.getQueryData(key)).toEqual(NEW);
  client.clear();
});
