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
 * - `io` is left out of the address while it is the default, and kept while moving between steps. It is also kept
 *   for the page in this tab's session storage, so going back to the summary (to an entry without `?io`) and opening another step keeps
 *   the person's choice (review #279).
 * - **One going back at a time**: a second Back or Escape before the browser has gone back is ignored, so the page
 *   never leaves the run (review #279).
 * - **Moves by the browser** (Back, Forward, a phone's back gesture) are told apart from the page's own
 *   (`movedByHistory`), so the views can put focus where the person is: the step's heading, or what opened it.
 */
import { useCallback, useSyncExternalStore } from "react";

/** Which half of a step's Input | Output box shows. */
export type IoTab = "input" | "output";

/** The mark on a history entry this page added for a step, so going back to the summary can undo it. */
const OWN_ENTRY = "oafRunStep";

/**
 * Where the tab last chosen is kept, for the page it was chosen on (the address loses `?io` when going back to the
 * summary): this browser tab's session storage, as `{ path, io }`.
 */
const CHOSEN_IO = "oaf.runs.io";
/** A `history.back()` of this page is under way: the next popstate ends it. */
let leaving = false;
/** Whether the last change of the address came from the browser (popstate) rather than from this page. */
let byHistory = false;

window.addEventListener("popstate", () => {
  leaving = false;
  byHistory = true;
});

/** Whether the selection last changed by the browser's Back or Forward, not by the page. */
export function movedByHistory(): boolean {
  return byHistory;
}

function remembered(): IoTab | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(CHOSEN_IO) ?? "null") as { path?: unknown; io?: unknown } | null;
    if (kept?.path !== window.location.pathname) return null;
    return kept.io === "input" || kept.io === "output" ? kept.io : null;
  } catch {
    return null;
  }
}

function remember(io: IoTab): void {
  try {
    sessionStorage.setItem(CHOSEN_IO, JSON.stringify({ path: window.location.pathname, io }));
  } catch {
    // No storage (private mode, full): the choice lives in the address only.
  }
}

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
  byHistory = false;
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
  const ioParam = useSyncExternalStore(subscribe, () => param("io") ?? remembered(), () => null);
  const io: IoTab | null = ioParam === "input" || ioParam === "output" ? ioParam : null;
  const select = useCallback((next: string) => {
    const current = param("step");
    if (current === next) return;
    // The last choice made (a tab, or a header link's Output) goes into the step's entry, so a reload keeps it; one in
    // the address and none remembered stays as it is.
    const io = remembered();
    write(io === null ? { step: next } : { step: next, io }, current === null ? "push" : "replace");
  }, []);
  const clear = useCallback(() => {
    if (param("step") === null || leaving) return;
    if (ownEntry()) {
      leaving = true;
      window.history.back();
      return;
    }
    write({ step: null }, "replace");
  }, []);
  const setIo = useCallback((next: IoTab) => {
    remember(next);
    // On the run summary the choice waits for the step it is for: written into the summary's entry, it stayed in the
    // address after Back (review #280 P3-2). `select` puts the remembered choice into the step's entry.
    if (param("step") !== null) write({ io: next }, "replace");
  }, []);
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

/**
 * Puts focus back on what opened step `id`, when the page still has it, or else on what stands for the step: its node
 * on the Drawing, its row's "Open step" in the List, its trace step, its timeline row; the first of them that is
 * shown. It is brought into view, so on a phone the browser's Back lands on the row the person left, not at the top
 * (review #279).
 *
 * Under 960 px the chosen step hid the main pane, which is shown and laid out again only after the step let go, and
 * the drawing is drawn anew then: so this waits, up to about a second, until the target is shown and keeps focus on
 * it while it settles. It stops as soon as the person moves focus elsewhere.
 */
export function focusStepOrigin(id: string, opener: HTMLElement | null = null): void {
  // A click that moved no focus leaves the page's body as the opener: the step's own node or row stands in then.
  if (opener === document.body) opener = null;
  const key = CSS.escape(id);
  const selectors = [`.react-flow__node[data-id="${key}"]`, `li[data-node="${key}"] [data-open-step]`, `[data-trace-step="${key}"]`, `[data-testid=timeline-row][data-node="${key}"]`];
  const shown = (el: HTMLElement) => el.getClientRects().length > 0;
  const target = (): { el: HTMLElement; shown: boolean } | null => {
    const found = [opener, ...selectors.flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])].filter((el): el is HTMLElement => el !== null && el.isConnected);
    const visible = found.find(shown);
    // Any, where nothing is laid out (yet, or at all).
    return visible ? { el: visible, shown: true } : found[0] ? { el: found[0], shown: false } : null;
  };
  let given: HTMLElement | null = null;
  let frames = 60;
  let held = 0;
  const step = () => {
    const now = document.activeElement;
    // The person moved on: their focus is theirs.
    if (given !== null && now !== given && now !== null && now !== document.body) return;
    const found = target();
    if (found !== null && now !== found.el) {
      given = found.el;
      held = 0;
      found.el.focus({ preventScroll: true });
      if (found.shown) found.el.scrollIntoView?.({ block: "nearest" });
    } else if (found?.shown && ++held >= 3) return;
    if (--frames > 0) requestAnimationFrame(step);
  };
  step();
}
