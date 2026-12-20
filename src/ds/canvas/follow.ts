// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the canvas remembers while it follows a run (`CanvasProps.attend`): which run it is following, the
 * step it last brought into view, and whether the person has moved the view since that run began. "The
 * person moved the view" belongs to one run: the next run follows again.
 */
export interface Follow {
  /** The run being followed (`CanvasProps.attendKey`); `undefined` until one is shown. */
  run: string | undefined;
  /** The step last brought into view (or the one the canvas opened on); `undefined` when none yet, for this run. */
  shown: string | null | undefined;
  /** The person dragged, scrolled, pinched, used a zoom control, tabbed to a step or picked one (click, Enter, Space), during this run. */
  moved: boolean;
}

export function newFollow(): Follow {
  return { run: undefined, shown: undefined, moved: false };
}

/**
 * A run is shown (`run` is its id). The first time a run id is seen, or when it changes to another, that run
 * is followed afresh: the view is the canvas's to move again and its first step to attend to is brought into
 * view. No run shown (`undefined`, as while editing) changes nothing, and neither does the same run again,
 * so leaving and coming back to the run the person already moved the view for leaves the view theirs.
 */
export function startRun(follow: Follow, run: string | undefined): void {
  if (run === undefined || run === follow.run) return;
  follow.run = run;
  follow.shown = undefined;
  follow.moved = false;
}

/**
 * The person moved the view. It counts only while a run is attended: a pan made while editing (`attending`
 * false) is not part of any run.
 */
export function personMoved(follow: Follow, attending: boolean): void {
  if (attending) follow.moved = true;
}

/**
 * The canvas is about to see `target`, the step that needs attention. True when the view should move to it:
 * the step is new (not the one already brought into view) and the person has not moved the view in this run.
 * No step (`null`, as when a run is put away) never moves the view and keeps the step shown, so coming back
 * to the same step does not move it again.
 */
export function shouldReveal(follow: Follow, target: string | null): boolean {
  if (target === null || target === follow.shown) return false;
  follow.shown = target;
  return !follow.moved;
}

/** The canvas opened with `target` already in view (or none): that is the step shown, not one to move to. */
export function openedOn(follow: Follow, target: string | null): void {
  follow.shown = target;
}
