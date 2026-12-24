// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One selection for the run page** (runs step 2, ph3 section 5): the step chosen on the diagram, in the timeline,
 * in the log or in the trace is one value, kept in the address as `?step=<id>`, so a shared link, a reload and the
 * browser's Back keep it. Which half of the step's Input | Output box shows is `?io=input|output`.
 *
 * - **Opening a step from the run summary adds a history entry**, so the browser's Back (and a phone's back gesture)
 *   returns to the summary. Moving from one step to another (Previous / Next, another node) replaces it: Back does
 *   not walk through every step looked at.
 * - **Going back to the summary** (the panel's Back, Escape) undoes the entry this page added when there is one,
 *   so the history holds no step the person already left; otherwise it removes `?step=` in place.
 * - `io` is left out of the address while it is the default, and kept while moving between steps.
 */
import { useCallback, useSyncExternalStore } from "react";

/** Which half of a step's Input | Output box shows. */
export type IoTab = "input" | "output";

/** The mark on a history entry this page added for a step, so going back to the summary can undo it. */
const OWN_ENTRY = "oafRunStep";

function subscribe(cb: () => void): () => void {
  window.addEventListener("popstate", cb);
  window.addEventListener(CHANGED, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(CHANGED, cb);
  };
}

/** Said on `window` when this module changed the address without a `popstate`. */
const CHANGED = "oaf:run-selection";

function param(name: string): string | null {
  const value = new URLSearchParams(window.location.search).get(name);
  return value === null || value === "" ? null : value;
}

function addressWith(changes: Record<string, string | null>): string {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

function write(changes: Record<string, string | null>, how: "push" | "replace"): void {
  const next = addressWith(changes);
  if (how === "push") window.history.pushState({ [OWN_ENTRY]: true }, "", next);
  else window.history.replaceState(window.history.state, "", next);
  window.dispatchEvent(new Event(CHANGED));
}

function ownEntry(): boolean {
  const state = window.history.state as Record<string, unknown> | null;
  return state !== null && typeof state === "object" && state[OWN_ENTRY] === true;
}

export interface RunSelection {
  /** The chosen step (`?step=`), or null for the run summary. */
  step: string | null;
  /** The tab the person chose in the Input | Output box (`?io=`), or null while they have not chosen one. */
  io: IoTab | null;
  /** Chooses a step: a new history entry when nothing was chosen, the same entry when moving between steps. */
  select(step: string): void;
  /** Back to the run summary. */
  clear(): void;
  /** Chooses the box's tab, kept while moving between steps. */
  setIo(io: IoTab): void;
}

export function useRunSelection(): RunSelection {
  const step = useSyncExternalStore(subscribe, () => param("step"), () => null);
  const ioParam = useSyncExternalStore(subscribe, () => param("io"), () => null);
  const io: IoTab | null = ioParam === "input" || ioParam === "output" ? ioParam : null;
  const select = useCallback((next: string) => {
    const current = param("step");
    if (current === next) return;
    write({ step: next }, current === null ? "push" : "replace");
  }, []);
  const clear = useCallback(() => {
    if (param("step") === null) return;
    if (ownEntry()) {
      window.history.back();
      return;
    }
    write({ step: null }, "replace");
  }, []);
  const setIo = useCallback((next: IoTab) => write({ io: next }, "replace"), []);
  return { step, io, select, clear, setIo };
}

/**
 * The tab the box opens on for a step (user answer 6): the person's own choice once they made one; otherwise
 * Output, or Input while the step is still working and has no output yet.
 */
export function ioFor(chosen: IoTab | null, step: { working: boolean; hasOutput: boolean }): IoTab {
  if (chosen !== null) return chosen;
  return step.working && !step.hasOutput ? "input" : "output";
}
