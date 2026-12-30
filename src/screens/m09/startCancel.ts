// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Cancel while a run starts** (oaf-ui#99, option B): `POST /v1/runs` has not answered yet, so there is no
 * run id to cancel. Pressing Cancel run stops the wait on screen and asks for the cancel as soon as the id
 * arrives (`POST /v1/runs/{run_id}/cancel`); the starting card says the run stops once it starts.
 *
 * - No answer within `CANCEL_ANSWER_WAIT_MS` of the press (or a start that failed without the service's
 *   answer: no response, a 5xx) is **unclear**: the run may or may not exist. *Check again* sends the same
 *   request once more with the same `Idempotency-Key` (the service answers a repeated key with the run it
 *   already made, M09 contract "`Idempotency-Key` on `startRun`"), so a run that exists is found and cancelled
 *   and no second run starts. A start with no key (a draft's test run) is not replayed.
 * - A start the service refused (4xx) did not start: the caller shows why, as before.
 * - The service ends a starting run that was asked to cancel by itself (`cancel_requested`); the run's card
 *   says Cancelling until the run is over (`CancelNote`). `run.not_cancellable` means it ended first.
 *
 * Without a press nothing changes: the start resolves with the POST's own answer, as before. oaf-api#211
 * tracks cancelling by key before the POST returns.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";

/** How long after Cancel run the card waits for the start's answer before saying it is unclear. */
export const CANCEL_ANSWER_WAIT_MS = 60_000;

/**
 * - `starting`: the start is out, nothing asked.
 * - `cancelling`: Cancel run was pressed; the cancel goes as soon as the id comes back.
 * - `unknown`: no answer in time, or a failure that was not the service's answer.
 * - `checking`: Check again is out.
 */
export type StartPhase = "starting" | "cancelling" | "unknown" | "checking";

/** What the starting card shows and does (`RunStarting`'s `cancel`). */
export interface StartView {
  phase: StartPhase;
  onCancel: () => void;
  /** Only for a start that can be sent again with the same key. */
  onCheckAgain?: () => void;
}

/** What one start ended with: the POST's answer, and whether a cancel was asked for and accepted. */
export interface StartAnswer<T> {
  data: T | undefined;
  error: unknown;
  /** Cancel run was pressed and the service took the cancel (or the run had already ended). */
  cancelRequested: boolean;
  /** Cancel run was pressed before the request went out: nothing was sent. */
  skipped?: boolean;
}

interface Posted<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

export function useStartCancel({ answerWaitMs = CANCEL_ANSWER_WAIT_MS }: { answerWaitMs?: number } = {}) {
  const client = useApi();
  const [phase, setPhase] = useState<StartPhase>("starting");
  const [replayable, setReplayable] = useState(false);
  const wanted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const again = useRef<(() => void) | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Asks for the cancel; true when the service took it or the run had already ended. */
  const cancel = useCallback(
    async (runId: string): Promise<boolean> => {
      try {
        const { error } = await client.POST("/v1/runs/{run_id}/cancel", { params: { path: { run_id: runId } }, body: {} });
        if (!error) return true;
        // It ended first: its card says how, and that it could not be cancelled.
        return isApiErrorBody(error) && error.error.code === "run.not_cancellable";
      } catch {
        return false;
      }
    },
    [client],
  );

  const start = useCallback(
    <T>(post: () => Promise<Posted<T>>, idOf: (data: T) => string, { replay = true }: { replay?: boolean } = {}): Promise<StartAnswer<T>> => {
      setReplayable(replay);
      return new Promise((resolve) => {
        let done = false;
        const finish = async (data: T | undefined, error: unknown) => {
          if (done) return;
          done = true;
          clearTimeout(timer.current);
          again.current = null;
          let cancelRequested = wanted.current;
          if (data !== undefined && cancelRequested) cancelRequested = await cancel(idOf(data));
          wanted.current = false;
          setPhase("starting");
          resolve({ data, error, cancelRequested });
        };
        // Pressed while the files were still uploading: the request never goes.
        if (wanted.current) {
          done = true;
          clearTimeout(timer.current);
          wanted.current = false;
          setPhase("starting");
          resolve({ data: undefined, error: undefined, cancelRequested: true, skipped: true });
          return;
        }
        const unclear = () => {
          if (!done) setPhase("unknown");
        };
        const attempt = () =>
          post().then(
            ({ data, error, response }) => {
              if (data !== undefined) return void finish(data, undefined);
              // A 5xx is not the service saying no to this run: with a cancel asked for, whether it exists is unclear.
              if (wanted.current && response.status >= 500) return unclear();
              void finish(undefined, error);
            },
            (thrown: unknown) => (wanted.current ? unclear() : void finish(undefined, thrown)),
          );
        again.current = replay
          ? () => {
              if (done) return;
              setPhase("checking");
              void attempt();
            }
          : null;
        void attempt();
      });
    },
    [cancel],
  );

  const onCancel = useCallback(() => {
    if (wanted.current) return;
    wanted.current = true;
    setPhase("cancelling");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase((now) => (now === "cancelling" ? "unknown" : now)), answerWaitMs);
  }, [answerWaitMs]);

  const onCheckAgain = useCallback(() => again.current?.(), []);

  const view: StartView = { phase, onCancel, onCheckAgain: replayable ? onCheckAgain : undefined };
  return { start, view };
}
