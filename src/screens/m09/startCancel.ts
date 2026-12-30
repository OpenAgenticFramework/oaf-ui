// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Cancel while a run starts** (oaf-ui#99, option B): `POST /v1/runs` has not answered yet, so there is no
 * run id to cancel. Pressing Cancel run stops the wait on screen and asks for the cancel as soon as the id
 * arrives (`POST /v1/runs/{run_id}/cancel`); the starting card says the run stops once it starts.
 *
 * - Each send is its own attempt (`begin()` when the send starts, `end()` when it leaves): a press that never
 *   reached a start (the files failed to upload) ends with it and never touches the next message.
 * - No answer within `CANCEL_ANSWER_WAIT_MS` of the press, or a start that failed without the service's answer
 *   (no response, a 5xx), is **unclear**: the run may or may not exist. The start then resolves as `unclear`, so
 *   the message box (or the Run dialog) is free again with the words still in it, while the card stays with
 *   *Check again* and the way to Runs. Check again sends the same request with the same `Idempotency-Key` (the
 *   service answers a repeated key with the run it already made, M09 contract "`Idempotency-Key` on
 *   `startRun`"), so a run that exists is found and cancelled and no second run starts. A start with no key (a
 *   draft's test run) is not replayed. Whichever answer comes later (the first request after all, or Check
 *   again) is still cancelled, and `onLate` hands its run to the screen while that attempt is the current one.
 * - A start the service refused (4xx) did not start: the caller shows why, as before.
 * - The service ends a starting run that was asked to cancel by itself (`cancel_requested`); the run's card
 *   says Cancelling until the run is over (`CancelNote`). `run.not_cancellable` means it ended first. A cancel
 *   the service did not take (no network) is `cancelFailed`, and the card says so.
 *
 * Without a press nothing changes: the start resolves with the POST's own answer, as before. oaf-api#211
 * tracks cancelling by key before the POST returns.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";

/** How long after Cancel run (or Check again) the card waits for the start's answer before saying it is unclear. */
export const CANCEL_ANSWER_WAIT_MS = 60_000;

/**
 * - `starting`: the start is out, nothing asked.
 * - `cancelling`: Cancel run was pressed; the cancel goes as soon as the id comes back.
 * - `unknown`: no answer in time, or a failure that was not the service's answer.
 * - `checking`: Check again is out.
 */
export type StartPhase = "starting" | "cancelling" | "unknown" | "checking";

/** Why a start is unclear: no answer in time after the press, or a failure that was not the service's answer. */
export type UnclearReason = "no_answer" | "failed";

/** What the starting card shows and does (`RunStarting`'s `cancel`). */
export interface StartView {
  phase: StartPhase;
  onCancel: () => void;
  /** Only for a start that can be sent again with the same key. */
  onCheckAgain?: () => void;
  /** Set in `unknown` and `checking`. */
  reason?: UnclearReason;
}

/** How the cancel went, once the id was known: sent (or the run had ended), or not taken by the service. */
export interface CancelOutcome {
  /** Cancel run was pressed and the service took the cancel, or the run had already ended. */
  cancelRequested: boolean;
  /** The run had ended before the cancel landed (`run.not_cancellable`). */
  endedFirst: boolean;
  /** Cancel run was pressed but the service did not take the cancel: the run goes on. */
  cancelFailed: boolean;
}

/** What one start ended with: the POST's answer, and what became of a press. */
export interface StartAnswer<T> extends CancelOutcome {
  data: T | undefined;
  error: unknown;
  /** Cancel run was pressed before the request went out: nothing was sent. */
  skipped?: boolean;
  /** Pressed, and no answer said whether the run exists: the card stays with Check again. */
  unclear?: boolean;
  /** Why it is unclear. */
  reason?: UnclearReason;
}

/** A run that came back after its start had already resolved as unclear (`onLate`). */
export interface LateRun<T> extends CancelOutcome {
  data: T;
}

interface Posted<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** One send: whether Cancel run was pressed, whether the request went out, and how it can be asked again. */
interface Attempt {
  wanted: boolean;
  started: boolean;
  done: boolean;
  timer?: ReturnType<typeof setTimeout>;
  again: (() => void) | null;
  /** Hands the box back with the start unclear; set once the request is out. */
  release: (reason: UnclearReason) => void;
}

const freshAttempt = (): Attempt => ({ wanted: false, started: false, done: false, again: null, release: () => {} });

export function useStartCancel({ answerWaitMs = CANCEL_ANSWER_WAIT_MS }: { answerWaitMs?: number } = {}) {
  const client = useApi();
  const [phase, setPhase] = useState<StartPhase>("starting");
  const [reason, setReason] = useState<UnclearReason | undefined>(undefined);
  const [replayable, setReplayable] = useState(false);
  const live = useRef<Attempt>(freshAttempt());
  useEffect(() => () => clearTimeout(live.current.timer), []);

  const show = useCallback((attempt: Attempt, next: StartPhase, why?: UnclearReason) => {
    if (live.current !== attempt) return;
    setPhase(next);
    if (why) setReason(why);
  }, []);

  /** A new send: whatever the last one left (a press, a timer, an unclear card) is put away. */
  const begin = useCallback(() => {
    clearTimeout(live.current.timer);
    live.current = freshAttempt();
    setPhase("starting");
    setReason(undefined);
    setReplayable(false);
  }, []);

  /** The send left (in its `finally`): a press that never reached a start goes with it. */
  const end = useCallback(() => {
    const attempt = live.current;
    if (attempt.started) return;
    clearTimeout(attempt.timer);
    live.current = freshAttempt();
    setPhase("starting");
    setReason(undefined);
  }, []);

  /** Asks for the cancel. */
  const cancel = useCallback(
    async (runId: string): Promise<CancelOutcome> => {
      try {
        const { error } = await client.POST("/v1/runs/{run_id}/cancel", { params: { path: { run_id: runId } }, body: {} });
        if (!error) return { cancelRequested: true, endedFirst: false, cancelFailed: false };
        // It ended first: its card says how, and that it could not be cancelled.
        if (isApiErrorBody(error) && error.error.code === "run.not_cancellable") return { cancelRequested: true, endedFirst: true, cancelFailed: false };
        return { cancelRequested: false, endedFirst: false, cancelFailed: true };
      } catch {
        return { cancelRequested: false, endedFirst: false, cancelFailed: true };
      }
    },
    [client],
  );

  /** Waits `answerWaitMs` for the attempt's answer, then says it is unclear and hands the box back. */
  const wait = useCallback(
    (attempt: Attempt) => {
      clearTimeout(attempt.timer);
      attempt.timer = setTimeout(() => {
        if (attempt.done || !attempt.started) return;
        attempt.release("no_answer");
      }, answerWaitMs);
    },
    [answerWaitMs],
  );

  const start = useCallback(
    <T>(
      post: () => Promise<Posted<T>>,
      idOf: (data: T) => string,
      { replay = true, onLate }: { replay?: boolean; onLate?: (late: LateRun<T>) => void } = {},
    ): Promise<StartAnswer<T>> => {
      const attempt = live.current;
      setReplayable(replay);
      return new Promise((resolve) => {
        let answered = false;
        const answer = (value: StartAnswer<T>) => {
          if (answered) return;
          answered = true;
          resolve(value);
        };
        const none: CancelOutcome = { cancelRequested: false, endedFirst: false, cancelFailed: false };
        // Pressed while the files were still uploading: the request never goes.
        if (attempt.wanted) {
          attempt.done = true;
          clearTimeout(attempt.timer);
          end();
          answer({ data: undefined, error: undefined, ...none, cancelRequested: true, skipped: true });
          return;
        }
        attempt.started = true;
        const finish = async (data: T | undefined, error: unknown) => {
          if (attempt.done) return;
          attempt.done = true;
          clearTimeout(attempt.timer);
          attempt.again = null;
          const outcome = data !== undefined && attempt.wanted ? await cancel(idOf(data)) : { ...none, cancelRequested: attempt.wanted };
          const current = live.current === attempt;
          if (current) {
            live.current = freshAttempt();
            setPhase("starting");
            setReason(undefined);
          }
          if (!answered) answer({ data, error, ...outcome });
          // Unclear before: the run turned up after all. It was cancelled above; the screen shows it if this is
          // still the send on screen.
          else if (data !== undefined && current) onLate?.({ data, ...outcome });
        };
        attempt.release = (why) => {
          if (attempt.done) return;
          show(attempt, "unknown", why);
          answer({ data: undefined, error: undefined, ...none, cancelRequested: true, unclear: true, reason: why });
        };
        const attemptOnce = () =>
          post().then(
            ({ data, error, response }) => {
              if (data !== undefined) return void finish(data, undefined);
              // A 5xx is not the service saying no to this run: with a cancel asked for, whether it exists is unclear.
              if (attempt.wanted && response.status >= 500) return attempt.release("failed");
              void finish(undefined, error);
            },
            (thrown: unknown) => (attempt.wanted ? attempt.release("failed") : void finish(undefined, thrown)),
          );
        attempt.again = replay
          ? () => {
              if (attempt.done) return;
              show(attempt, "checking");
              // Check again has the same limit as the first wait.
              wait(attempt);
              void attemptOnce();
            }
          : null;
        void attemptOnce();
      });
    },
    [cancel, end, show, wait],
  );

  const onCancel = useCallback(() => {
    const attempt = live.current;
    if (attempt.wanted) return;
    attempt.wanted = true;
    setPhase("cancelling");
    wait(attempt);
  }, [wait]);

  const onCheckAgain = useCallback(() => live.current.again?.(), []);

  const unclear = phase === "unknown" || phase === "checking";
  const view: StartView = { phase, onCancel, onCheckAgain: replayable ? onCheckAgain : undefined, reason: unclear ? reason : undefined };
  return { begin, end, start, view, unclear };
}
