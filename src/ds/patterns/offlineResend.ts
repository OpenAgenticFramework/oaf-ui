// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useSyncExternalStore } from "react";

/**
 * Whether the page on screen sends its changes by itself once the connection is back, so the offline
 * banner (one, in the shell) promises only what is true. Only the agent editor's autosave does: it
 * keeps what was typed and retries when the browser is back online. Everywhere else, a change made
 * while offline may need to be done again, and the banner says so.
 *
 * A screen that re-sends calls `useResendsWhenBack(true)` while it can; `OfflineBanner` reads the answer
 * with `useResendsWhenBackOnScreen`. A count, not a flag, so two such screens at once (or one leaving
 * as another arrives) cannot switch it off early.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let count = 0;

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(): void {
  for (const listener of listeners) listener();
}

/** Called by a screen whose changes are sent again by themselves when the connection is back. */
export function useResendsWhenBack(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    count += 1;
    emit();
    return () => {
      count -= 1;
      emit();
    };
  }, [active]);
}

/** True while a screen on the page re-sends its changes when the connection is back. */
export function useResendsWhenBackOnScreen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => count > 0,
    () => false,
  );
}
