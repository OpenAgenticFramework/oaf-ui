// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Robots to offer, and what a page remembers of them** (oaf-api `suggestAgentRobots`, glue M06 amendment
 * OpenAgenticFramework#240).
 *
 * The API hands out seeds whose robots no live agent of the workspace has now (`POST /v1/agents/robot-seeds`), in
 * batches of `BATCH`, each with another hue and another head than the current one. "Another robot" takes the next of
 * them locally, so a press asks nothing of the network; a new batch is read when fewer than `LOW` are left. Nothing is
 * reserved: if another agent takes one before it is saved, the API stores a free one instead and answers it, and the
 * page says so (`noteRobotTaken`).
 *
 * Per agent, for the session: the robots this person went through (Back to the previous one walks them back, also
 * after a save, and after switching tabs) and whether the last save stored another robot than the one sent.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { robotFeatures } from "../../ds/avatar";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/robotChoice.json";

// The robot row's words, for every place that offers or reports a robot (New agent, a template's form, the made screen).
addCatalogue(words);

/** Seeds asked for at a time (the API allows 1..12). */
export const BATCH = 8;
/** A new batch is read when fewer are left. */
const LOW = 3;

/** Whether `seed`'s robot has another hue and another head than `from`'s, so the change is plain at a glance. */
export function looksOther(seed: string, from: string): boolean {
  const a = robotFeatures(seed);
  const b = robotFeatures(from);
  return a.hue !== b.hue && a.head !== b.head;
}

export interface RobotSeeds {
  /** The next robot after `current`, taken from the batch (with `current`, if it was one); `undefined` while none is in. */
  take(current: string | null): string | undefined;
  /** The first seed of the batch, without taking it: an agent not made yet shows it first. */
  first: string | undefined;
  /** No seed is in yet and a batch is being read. */
  waiting: boolean;
  /** The last batch could not be read (and none is left). */
  error: ApiErrorBody | null;
}

/**
 * Free seeds from the API, read while `enabled`. `current` is the robot shown now: a batch is asked to differ from it.
 * A seed of the batch that does not look other than the current robot waits for a later press; if none does, the
 * first is taken (still free, and still another robot).
 */
export function useRobotSeeds(enabled: boolean, current: string | null): RobotSeeds {
  const client = useApi();
  const [queue, setQueue] = useState<string[]>([]);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [reading, setReading] = useState(false);
  const inFlight = useRef(false);
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  });
  const refill = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setReading(true);
    try {
      const from = currentRef.current;
      const { data, error: refused } = await client.POST("/v1/agents/robot-seeds", { body: { count: BATCH, ...(from ? { differ_from: from } : {}) } });
      if (!data) throw refused;
      setQueue((held) => [...held, ...data.seeds.filter((seed) => !held.includes(seed))]);
      setError(null);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      inFlight.current = false;
      setReading(false);
    }
  }, [client]);
  const low = queue.length < LOW;
  useEffect(() => {
    if (enabled && low && error === null) void refill();
  }, [enabled, low, error, refill]);
  const take = useCallback(
    (from: string | null) => {
      const candidates = queue.filter((seed) => seed !== from);
      const next = (from ? candidates.find((seed) => looksOther(seed, from)) : undefined) ?? candidates[0];
      if (next !== undefined) setQueue((held) => held.filter((seed) => seed !== next && seed !== from));
      return next;
    },
    [queue],
  );
  return { take, first: queue[0], waiting: queue.length === 0 && (reading || (enabled && error === null)), error: queue.length === 0 ? error : null };
}

/**
 * The robot of an agent not made yet (New agent, a template's form): the first free seed once read, Another robot
 * and Back to the previous one, all in this place's state. `seed` is `null` until the first batch is in, and stays
 * `null` if it cannot be read: the API then picks a free robot when the agent is made.
 */
export function useNewRobot(enabled = true) {
  // The robot this person moved to; until then, the batch's first.
  const [picked, setPicked] = useState<string | null>(null);
  const [history, setHistory] = useState<readonly string[]>([]);
  const [move, setMove] = useState<"picked" | "back" | null>(null);
  const seeds = useRobotSeeds(enabled, picked);
  const seed = picked ?? seeds.first ?? null;
  return {
    seed,
    history,
    move,
    waiting: seeds.waiting,
    error: seeds.error,
    onAnother() {
      if (seed === null) return;
      const next = seeds.take(seed);
      if (next === undefined) return;
      setHistory((held) => [...held, seed]);
      setPicked(next);
      setMove("picked");
    },
    onBack() {
      const previous = history[history.length - 1];
      if (previous === undefined) return;
      setHistory((held) => held.slice(0, -1));
      setPicked(previous);
      setMove("back");
    },
  };
}

/** What a page remembers of one agent's robot for the session. */
interface Remembered {
  /** The robots shown before this one, the last one most recent. */
  history: readonly string[];
  /** The last save stored another robot than the one sent (another agent took it just before). */
  taken: boolean;
}

const EMPTY: Remembered = { history: [], taken: false };
const remembered = new Map<string, Remembered>();
const listeners = new Set<() => void>();

function update(agentId: string, change: (held: Remembered) => Remembered): void {
  remembered.set(agentId, change(remembered.get(agentId) ?? EMPTY));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One agent's remembered robots and the taken note (see the module's notes). */
export function useRemembered(agentId: string): Remembered {
  return useSyncExternalStore(subscribe, () => remembered.get(agentId) ?? EMPTY);
}

/** The robot `seed` was left for another: it goes on the history, and the taken note goes away. */
export function rememberLeft(agentId: string, seed: string): void {
  update(agentId, (held) => ({ history: [...held.history, seed], taken: false }));
}

/** Back to the previous robot: off the history, and the taken note goes away. */
export function forgetLast(agentId: string): void {
  update(agentId, (held) => ({ history: held.history.slice(0, -1), taken: false }));
}

/**
 * A save of `agentId` sent one robot and the API stored another, free one (another agent took the sent one just
 * before): the page shows the stored robot with the note. The sent one is not kept on the history (it is taken).
 */
export function noteRobotTaken(agentId: string): void {
  update(agentId, (held) => ({ ...held, taken: true }));
}

/** Whether a write's answer stored another robot than the one it sent (`undefined`: it sent none). */
export function robotWasTaken(sent: string | undefined, stored: string): boolean {
  return sent !== undefined && sent !== stored;
}

/** For tests: forget every agent's history. */
export function forgetAllRobots(): void {
  remembered.clear();
  for (const listener of listeners) listener();
}
