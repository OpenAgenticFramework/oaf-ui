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

/** The next robot after `from` in `held`: one with another hue and head if there is one, else the first other. */
function pick(held: readonly string[], from: string | null): string | undefined {
  const candidates = held.filter((seed) => seed !== from);
  return (from ? candidates.find((seed) => looksOther(seed, from)) : undefined) ?? candidates[0];
}

export interface RobotSeeds {
  /**
   * The next robot after `current` (another hue and head when the batch has one), taken from the batch; when none is
   * left, a new batch is read and its first is answered. `undefined`: none to offer (the read failed, or the
   * workspace has no other free robot).
   */
  take(current: string | null): Promise<string | undefined>;
  /** The first seed of the batch, without taking it: an agent not made yet shows it first. */
  first: string | undefined;
  /** A batch is being read and there is no robot to offer meanwhile: Another robot is busy. */
  waiting: boolean;
  /** The workspace has no other free robot now (the last batch was short, and none of it is left to offer): disabled. */
  noneLeft: boolean;
  /** The last read failed and there is no robot to offer: said under the row; a press reads again. */
  error: ApiErrorBody | null;
}

/**
 * Free seeds from the API, read while `enabled`. `current` is the robot shown now: a batch is asked to differ from it.
 * A seed of the batch that does not look other than the current robot waits for a later press; if none does, the
 * first is taken (still free, and still another robot).
 *
 * A batch may come back short, or empty in a nearly full workspace (oaf-api `suggestAgentRobots`): a short one is
 * used as it is, and once none of it is left to offer (also a batch of one, the robot already shown) Another robot is
 * disabled with the reason. Nothing is read again by itself, so nothing spins. A failed read leaves the button
 * enabled: the next press reads again.
 *
 * `showsFirst`: until a robot is picked (`current` is `null`), the place shows the batch's first seed (an agent not
 * made yet). That seed is then the robot shown: it is not another robot to offer, and later reads differ from it.
 */
export function useRobotSeeds(enabled: boolean, current: string | null, showsFirst = false): RobotSeeds {
  const client = useApi();
  const [queue, setQueue] = useState<string[]>([]);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [reading, setReading] = useState(false);
  const [noneLeft, setNoneLeft] = useState(false);
  const inFlight = useRef<Promise<string[]> | null>(null);
  const queueRef = useRef<string[]>([]);
  // The queue lives in the ref (a press and a read both change it before the next render); the state draws it.
  const shown = current ?? (showsFirst ? (queue[0] ?? null) : null);
  const currentRef = useRef(shown);
  useEffect(() => {
    currentRef.current = shown;
  });
  const refill = useCallback((): Promise<string[]> => {
    if (inFlight.current) return inFlight.current;
    setReading(true);
    const read = (async () => {
      try {
        const from = currentRef.current;
        const { data, error: refused } = await client.POST("/v1/agents/robot-seeds", { body: { count: BATCH, ...(from ? { differ_from: from } : {}) } });
        if (!data) throw refused;
        const fresh = data.seeds.filter((seed) => !queueRef.current.includes(seed));
        queueRef.current = [...queueRef.current, ...fresh];
        setQueue(queueRef.current);
        setError(null);
        // Fewer than asked: the workspace had no more free robots (an empty batch says so outright).
        setNoneLeft(data.seeds.length < BATCH);
        return fresh;
      } catch (thrown) {
        setError(asErrorBody(thrown));
        return [];
      } finally {
        inFlight.current = null;
        setReading(false);
      }
    })();
    inFlight.current = read;
    return read;
  }, [client]);
  // The first batch, once: later ones are read as the batch runs low (`take`).
  const started = useRef(false);
  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    void refill();
  }, [enabled, refill]);
  // One press at a time: a press while the batch is read waits for it, and another press meanwhile is ignored.
  const taking = useRef(false);
  const take = useCallback(
    async (from: string | null) => {
      if (taking.current) return undefined;
      taking.current = true;
      try {
        let next = pick(queueRef.current, from);
        if (next === undefined) {
          // A new batch, asked to differ from the robot shown.
          currentRef.current = from;
          await refill();
          next = pick(queueRef.current, from);
        }
        if (next === undefined) return undefined;
        queueRef.current = queueRef.current.filter((seed) => seed !== next && seed !== from);
        setQueue(queueRef.current);
        currentRef.current = next;
        if (queueRef.current.length < LOW) void refill();
        return next;
      } finally {
        taking.current = false;
      }
    },
    [refill],
  );
  const available = queue.some((seed) => seed !== shown);
  return {
    take,
    first: queue[0],
    waiting: reading && !available,
    noneLeft: noneLeft && !available && !reading,
    error: available ? null : error,
  };
}

/**
 * What a robot row last said in its status line: the move (its words) or words of the place's own (the picture
 * removed), and a counter, so a repeated action is a new announcement.
 */
export interface RobotSaid {
  move?: "picked" | "back";
  text?: string;
  n: number;
}

/** The robot an agent will have, handed from New agent to a template's form (the person's choice and its history). */
export interface HandedRobot {
  seed: string;
  history: readonly string[];
}

// By template slug: the form reads it as it opens and clears it once drawn (reading twice under StrictMode is safe).
const handed = new Map<string, HandedRobot>();

/** New agent hands its robot to the template form it opens, so the form shows the same one (and Back still works). */
export function handOverRobot(slug: string, robot: HandedRobot): void {
  handed.set(slug, robot);
}

/** The robot New agent handed to `slug`'s form, if any. */
export function handedRobot(slug: string): HandedRobot | null {
  return handed.get(slug) ?? null;
}

/** The form for `slug` has taken the handed robot: a form opened later starts afresh. */
export function clearHandedRobot(slug: string): void {
  handed.delete(slug);
}

/**
 * The robot of an agent not made yet (New agent, a template's form, Copy): the first free seed once read, Another
 * robot and Back to the previous one, all in this place's state. `seed` is `null` until the first batch is in, and
 * stays `null` if it cannot be read: the API then picks a free robot when the agent is made. `from`: a robot handed
 * over (`handedRobot`), shown first with its history.
 */
export function useNewRobot(enabled = true, from: HandedRobot | null = null) {
  // The robot this person moved to; until then, the batch's first.
  const [picked, setPicked] = useState<string | null>(from?.seed ?? null);
  const [history, setHistory] = useState<readonly string[]>(from?.history ?? []);
  const [move, setMove] = useState<"picked" | "back" | null>(null);
  const [said, setSaid] = useState<RobotSaid | null>(null);
  const seeds = useRobotSeeds(enabled, picked, true);
  const seed = picked ?? seeds.first ?? null;
  const say = (word: "picked" | "back") => {
    setMove(word);
    setSaid((held) => ({ move: word, n: (held?.n ?? 0) + 1 }));
  };
  return {
    seed,
    history,
    move,
    said,
    waiting: seeds.waiting,
    noneLeft: seeds.noneLeft,
    error: seeds.error,
    async onAnother() {
      // No robot yet (the first read failed): a press reads again, and the first one shows, with nothing to go back to.
      if (seed === null) {
        const first = await seeds.take(null);
        if (first !== undefined) setPicked(first);
        return;
      }
      const next = await seeds.take(seed);
      if (next === undefined) return;
      setHistory((held) => [...held, seed]);
      setPicked(next);
      say("picked");
    },
    onBack() {
      const previous = history[history.length - 1];
      if (previous === undefined) return;
      setHistory((held) => held.slice(0, -1));
      setPicked(previous);
      say("back");
    },
  };
}

/** What a page remembers of one agent's robot for the session. */
interface Remembered {
  /** The robots shown before this one, the last one most recent. */
  history: readonly string[];
  /** The last save stored another robot than the one sent (another agent took it just before). */
  taken: boolean;
  /** The page head showed the taken note on arrival already: later visits show it in the Picture field only. */
  headShown?: boolean;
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
 * A save of `agentId` sent robot `sent` and the API stored another, free one (another agent took the sent one just
 * before): the page shows the stored robot with the note. The sent one leaves the history too (it is taken, so Back
 * must not offer it).
 */
export function noteRobotTaken(agentId: string, sent: string): void {
  update(agentId, (held) => ({ history: held.history.filter((seed) => seed !== sent), taken: true, headShown: false }));
}

/** Whether the page head should say the robot was taken as the person arrives: once per taken robot. */
export function takenOnArrival(agentId: string): boolean {
  const held = remembered.get(agentId);
  return held?.taken === true && !held.headShown;
}

/** The page head said it: it does not again on a later visit. */
export function markHeadShown(agentId: string): void {
  const held = remembered.get(agentId);
  if (held?.taken && !held.headShown) remembered.set(agentId, { ...held, headShown: true });
}

/** The robot the person chose was stored as it was: no note. */
export function clearRobotTaken(agentId: string): void {
  if (remembered.get(agentId)?.taken) update(agentId, (held) => ({ ...held, taken: false }));
}

/** The robot `seed` was left, but the choice that left it did not save: it is shown again, so it leaves the history. */
export function forgetLeft(agentId: string, seed: string): void {
  const held = remembered.get(agentId);
  if (held && held.history[held.history.length - 1] === seed) update(agentId, (h) => ({ ...h, history: h.history.slice(0, -1) }));
}

/** A taken robot sent but not the person's latest choice any more (they moved on): it only leaves the history. */
export function dropFromHistory(agentId: string, seed: string): void {
  if (remembered.get(agentId)?.history.includes(seed)) update(agentId, (held) => ({ ...held, history: held.history.filter((s) => s !== seed) }));
}

/** Whether a write's answer stored another robot than the one it sent (`undefined`: it sent none). */
export function robotWasTaken(sent: string | undefined, stored: string): boolean {
  return sent !== undefined && sent !== stored;
}

/** For tests: forget every agent's history. */
export function forgetAllRobots(): void {
  remembered.clear();
  handed.clear();
  for (const listener of listeners) listener();
}
